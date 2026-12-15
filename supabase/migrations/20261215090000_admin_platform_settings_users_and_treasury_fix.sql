-- =====================================================================
-- 3DLib. — Pengaturan Platform Dinamis, Manajemen Pengguna Admin (Ban/Hapus),
--          & Perbaikan Pencatatan Potongan Layanan ke Kas Admin
-- Mencakup:
--   1. Helper RBAC (`is_admin_user`, `is_seller_or_admin`) aman untuk `anon`
--   2. Tabel singleton `public.platform_settings` + helper `get_platform_fee_percent()`
--   3. Perbaikan `public.platform_treasury` (kolom rekening tujuan & order_code),
--      perhitungan potongan dinamis pada `enforce_order_item_integrity()`,
--      trigger `AFTER INSERT OR UPDATE` `record_order_paid_to_treasury()` +
--      backfill penuh semua pesanan lunas, serta RPC 5-parameter
--      `withdraw_admin_treasury(...)`
--   4. RPC manajemen pengguna admin: `admin_set_user_active` (sinkron ke
--      `profiles.is_active` & `auth.users.banned_until`) dan `admin_delete_user`
--   5. Registrasi idempoten `platform_settings`, `platform_treasury`, dan
--      `profiles` ke publikasi `supabase_realtime`
--
-- Jalankan di Supabase SQL Editor atau `supabase db push`.
-- 100% idempoten — aman dijalankan berulang kali.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. HELPER RBAC (SECURITY DEFINER, aman untuk `anon` & `authenticated`)
-- ---------------------------------------------------------------------
create or replace function public.is_seller_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role in ('seller', 'admin')
        and p.is_active is not false
    );
$$;

create or replace function public.is_admin_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
        and p.is_active is not false
    );
$$;

revoke all on function public.is_seller_or_admin() from public, anon;
grant execute on function public.is_seller_or_admin() to authenticated;

revoke all on function public.is_admin_user() from public;
grant execute on function public.is_admin_user() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. PENGATURAN PLATFORM DINAMIS (`public.platform_settings`)
-- ---------------------------------------------------------------------
create table if not exists public.platform_settings (
  id                   int primary key default 1 check (id = 1),
  platform_fee_percent numeric(5,2) not null default 10.00
                         check (platform_fee_percent >= 0 and platform_fee_percent <= 50),
  min_payout_amount    numeric(14,2) not null default 10000.00
                         check (min_payout_amount >= 0),
  require_asset_review boolean not null default true,
  regulation_title     text not null default 'Regulasi & Ketentuan 3DLib.',
  regulation_content   text not null default E'1. Seluruh aset 3D yang diunggah wajib merupakan karya asli kreator dan bebas pelanggaran hak cipta.\n2. Potongan layanan platform dikenakan otomatis pada setiap transaksi penjualan yang lunas sesuai persentase aktif.\n3. Akun yang melanggar ketentuan dapat dinonaktifkan atau dihapus oleh pengelola.',
  updated_by           uuid references public.profiles (id) on delete set null,
  updated_at           timestamptz not null default now()
);

insert into public.platform_settings (id)
values (1)
on conflict (id) do nothing;

alter table public.platform_settings enable row level security;
alter table public.platform_settings no force row level security;

drop policy if exists "platform_settings_select_public" on public.platform_settings;
create policy "platform_settings_select_public"
  on public.platform_settings
  as permissive
  for select
  to anon, authenticated
  using (true);

drop policy if exists "platform_settings_update_admin_only" on public.platform_settings;
create policy "platform_settings_update_admin_only"
  on public.platform_settings
  as permissive
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

revoke all on public.platform_settings from public;
grant select on public.platform_settings to anon, authenticated;
grant update on public.platform_settings to authenticated;

create or replace function public.get_platform_fee_percent()
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select ps.platform_fee_percent from public.platform_settings ps where ps.id = 1),
    10.00
  );
$$;

revoke all on function public.get_platform_fee_percent() from public;
grant execute on function public.get_platform_fee_percent() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. PERBAIKAN KAS ADMIN (`public.platform_treasury`) & FEE DINAMIS
-- ---------------------------------------------------------------------
create table if not exists public.platform_treasury (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid references public.orders (id) on delete set null,
  order_item_id     uuid unique references public.order_items (id) on delete set null,
  order_code        text,
  entry_type        text not null check (entry_type in ('platform_fee', 'withdrawal', 'adjustment')),
  gross_sale_amount numeric(14,2) not null default 0,
  amount            numeric(14,2) not null,
  bank_name         text,
  account_number    text,
  account_holder    text,
  description       text,
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now()
);

alter table public.platform_treasury add column if not exists order_code text;
alter table public.platform_treasury add column if not exists bank_name text;
alter table public.platform_treasury add column if not exists account_number text;
alter table public.platform_treasury add column if not exists account_holder text;

create index if not exists platform_treasury_created_at_idx
  on public.platform_treasury (created_at desc);

create index if not exists platform_treasury_order_id_idx
  on public.platform_treasury (order_id);

-- Perbarui `enforce_order_item_integrity()` agar menggunakan persentase potongan
-- platform dinamis dari `platform_settings` dan mendukung sinkronisasi internal
create or replace function public.enforce_order_item_integrity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_is_trusted_server boolean := v_caller_role = 'service_role'
    or (v_caller_role = '' and session_user in ('postgres', 'supabase_admin'));
  v_allow_internal_sync boolean :=
    coalesce(current_setting('app.internal_order_sync', true), '') = 'on';
  v_is_admin boolean := public.is_admin_user();
  v_order record;
  v_asset record;
  v_fee_pct numeric;
  v_price numeric(14,2);
  v_expected_fee numeric(14,2);
begin
  if v_caller_role = 'anon' then
    raise exception 'Autentikasi diperlukan untuk mengakses item pesanan.';
  end if;

  if tg_op = 'UPDATE' then
    if not v_is_trusted_server and not v_is_admin and not v_allow_internal_sync then
      if new.order_id is distinct from old.order_id
        or new.asset_id is distinct from old.asset_id
        or new.seller_id is distinct from old.seller_id
        or new.price_at_purchase is distinct from old.price_at_purchase
        or new.platform_fee is distinct from old.platform_fee
        or new.seller_net_amount is distinct from old.seller_net_amount
      then
        raise exception 'Data transaksi item pesanan tidak dapat dimodifikasi secara langsung.';
      end if;
    end if;
    return new;
  end if;

  select o.id, o.buyer_id, o.status
  into v_order
  from public.orders o
  where o.id = new.order_id;

  if not found then
    raise exception 'Pesanan induk tidak ditemukan.';
  end if;

  if not v_is_trusted_server and not v_is_admin then
    if auth.uid() is null or v_order.buyer_id <> auth.uid() then
      raise exception 'Anda tidak memiliki izin menambahkan item ke pesanan milik akun lain.';
    end if;
    if v_order.status <> 'pending' then
      raise exception 'Item hanya dapat ditambahkan ke pesanan berstatus pending.';
    end if;
  end if;

  select a.id, a.seller_id, a.price, a.status
  into v_asset
  from public.assets a
  where a.id = new.asset_id;

  if not found or v_asset.status <> 'published' then
    raise exception 'Aset tidak ditemukan atau belum berstatus published.';
  end if;

  if v_asset.seller_id = v_order.buyer_id then
    raise exception 'Kreator tidak diperbolehkan membeli aset miliknya sendiri.';
  end if;

  if new.seller_id is distinct from v_asset.seller_id then
    raise exception 'seller_id item pesanan tidak cocok dengan pemilik aset asli.';
  end if;

  if new.price_at_purchase is distinct from v_asset.price then
    raise exception 'Harga item pesanan tidak cocok dengan harga aset yang dipublikasikan.';
  end if;

  v_fee_pct := public.get_platform_fee_percent();
  v_price := round(v_asset.price::numeric, 2);
  v_expected_fee := round(v_price * (v_fee_pct / 100.0), 2);
  new.seller_id := v_asset.seller_id;
  new.price_at_purchase := v_price;
  new.platform_fee := v_expected_fee;
  new.seller_net_amount := round(v_price - v_expected_fee, 2);
  new.download_count := 0;

  return new;
end;
$$;

drop trigger if exists on_order_items_integrity_guard on public.order_items;
create trigger on_order_items_integrity_guard
  before insert or update on public.order_items
  for each row execute function public.enforce_order_item_integrity();

-- Trigger pencatatan Kas Admin saat pesanan lunas (INSERT maupun UPDATE)
create or replace function public.record_order_paid_to_treasury()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fee_pct numeric;
  v_fallback_fee numeric(14,2);
begin
  if tg_op = 'UPDATE' and old.status is not distinct from 'paid' then
    return new;
  end if;

  v_fee_pct := public.get_platform_fee_percent();

  -- Pastikan item pesanan berharga > 0 yang belum terisi platform_fee dihitung otomatis
  if v_fee_pct > 0 then
    perform set_config('app.internal_order_sync', 'on', true);

    update public.order_items oi
    set
      platform_fee = round(oi.price_at_purchase::numeric * (v_fee_pct / 100.0), 2),
      seller_net_amount = round(
        oi.price_at_purchase::numeric - round(oi.price_at_purchase::numeric * (v_fee_pct / 100.0), 2),
        2
      )
    where oi.order_id = new.id
      and coalesce(oi.price_at_purchase, 0) > 0
      and coalesce(oi.platform_fee, 0) = 0;

    perform set_config('app.internal_order_sync', 'off', true);
  end if;

  -- Catat setiap potongan item pesanan ke Kas Admin
  insert into public.platform_treasury (
    order_id,
    order_item_id,
    order_code,
    entry_type,
    gross_sale_amount,
    amount,
    description
  )
  select
    new.id,
    oi.id,
    new.order_code,
    'platform_fee',
    round(coalesce(oi.price_at_purchase, 0)::numeric, 2),
    round(coalesce(oi.platform_fee, 0)::numeric, 2),
    'Potongan layanan dari pesanan ' || new.order_code
  from public.order_items oi
  where oi.order_id = new.id
    and coalesce(oi.platform_fee, 0) > 0
  on conflict (order_item_id) do nothing;

  -- Fallback tingkat pesanan jika belum ada entri kas dari order_items
  if not exists (
    select 1
    from public.platform_treasury pt
    where pt.order_id = new.id
      and pt.entry_type = 'platform_fee'
  ) then
    v_fallback_fee := round(
      coalesce(
        nullif(coalesce(new.platform_fee_total, 0), 0),
        case
          when coalesce(new.total_amount, 0) > 0 and v_fee_pct > 0
            then new.total_amount::numeric * (v_fee_pct / 100.0)
          else 0
        end
      )::numeric,
      2
    );

    if v_fallback_fee > 0 then
      insert into public.platform_treasury (
        order_id,
        order_item_id,
        order_code,
        entry_type,
        gross_sale_amount,
        amount,
        description
      )
      values (
        new.id,
        null,
        new.order_code,
        'platform_fee',
        round(coalesce(new.total_amount, 0)::numeric, 2),
        v_fallback_fee,
        'Potongan layanan dari pesanan ' || new.order_code
      );
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_order_paid_treasury on public.orders;
create trigger on_order_paid_treasury
  after insert or update on public.orders
  for each row
  when (new.status = 'paid')
  execute function public.record_order_paid_to_treasury();

-- Backfill idempoten seluruh pesanan `paid` yang sudah ada ke `platform_treasury`
do $$
declare
  v_fee_pct numeric := public.get_platform_fee_percent();
begin
  -- Lengkapi order_code pada entri lama yang belum memilikinya
  update public.platform_treasury pt
  set order_code = o.order_code
  from public.orders o
  where pt.order_id = o.id
    and pt.order_code is null;

  -- Lengkapi platform_fee yang masih 0 pada item pesanan lunas
  if v_fee_pct > 0 then
    perform set_config('app.internal_order_sync', 'on', true);

    update public.order_items oi
    set
      platform_fee = round(oi.price_at_purchase::numeric * (v_fee_pct / 100.0), 2),
      seller_net_amount = round(
        oi.price_at_purchase::numeric - round(oi.price_at_purchase::numeric * (v_fee_pct / 100.0), 2),
        2
      )
    from public.orders o
    where oi.order_id = o.id
      and o.status = 'paid'
      and coalesce(oi.price_at_purchase, 0) > 0
      and coalesce(oi.platform_fee, 0) = 0;

    perform set_config('app.internal_order_sync', 'off', true);
  end if;

  -- Backfill per order_item untuk semua pesanan lunas
  insert into public.platform_treasury (
    order_id,
    order_item_id,
    order_code,
    entry_type,
    gross_sale_amount,
    amount,
    description,
    created_at
  )
  select
    o.id,
    oi.id,
    o.order_code,
    'platform_fee',
    round(coalesce(oi.price_at_purchase, 0)::numeric, 2),
    round(coalesce(oi.platform_fee, 0)::numeric, 2),
    'Potongan layanan dari pesanan ' || o.order_code,
    coalesce(o.paid_at, o.created_at, now())
  from public.orders o
  join public.order_items oi on oi.order_id = o.id
  where o.status = 'paid'
    and coalesce(oi.platform_fee, 0) > 0
  on conflict (order_item_id) do nothing;

  -- Backfill fallback tingkat pesanan bila pesanan lunas belum punya entri kas sama sekali
  insert into public.platform_treasury (
    order_id,
    order_item_id,
    order_code,
    entry_type,
    gross_sale_amount,
    amount,
    description,
    created_at
  )
  select
    o.id,
    null,
    o.order_code,
    'platform_fee',
    round(coalesce(o.total_amount, 0)::numeric, 2),
    round(
      coalesce(
        nullif(coalesce(o.platform_fee_total, 0), 0),
        case
          when coalesce(o.total_amount, 0) > 0 and v_fee_pct > 0
            then o.total_amount::numeric * (v_fee_pct / 100.0)
          else 0
        end
      )::numeric,
      2
    ),
    'Potongan layanan dari pesanan ' || o.order_code,
    coalesce(o.paid_at, o.created_at, now())
  from public.orders o
  where o.status = 'paid'
    and not exists (
      select 1
      from public.platform_treasury pt
      where pt.order_id = o.id
        and pt.entry_type = 'platform_fee'
    )
    and round(
      coalesce(
        nullif(coalesce(o.platform_fee_total, 0), 0),
        case
          when coalesce(o.total_amount, 0) > 0 and v_fee_pct > 0
            then o.total_amount::numeric * (v_fee_pct / 100.0)
          else 0
        end
      )::numeric,
      2
    ) > 0;
end;
$$;

-- Hapus overload lama 2-argumen agar PostgREST tidak pernah ambigu
drop function if exists public.withdraw_admin_treasury(numeric, text);

create or replace function public.withdraw_admin_treasury(
  p_amount numeric,
  p_bank_name text default null,
  p_account_number text default null,
  p_account_holder text default null,
  p_note text default null
)
returns public.platform_treasury
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_amount numeric(14,2) := round(coalesce(p_amount, 0)::numeric, 2);
  v_bank_name text := nullif(left(trim(coalesce(p_bank_name, '')), 80), '');
  v_account_number text := nullif(left(trim(coalesce(p_account_number, '')), 40), '');
  v_account_holder text := nullif(left(trim(coalesce(p_account_holder, '')), 100), '');
  v_note text := left(coalesce(nullif(trim(coalesce(p_note, '')), ''), 'Penarikan kas admin'), 500);
  v_balance numeric(14,2);
  v_entry public.platform_treasury;
begin
  if v_uid is null or not public.is_admin_user() then
    raise exception 'Hanya admin yang dapat mencatat penarikan kas.';
  end if;

  if v_amount <= 0 then
    raise exception 'Nominal penarikan harus lebih besar dari nol.';
  end if;

  perform pg_advisory_xact_lock(hashtext('platform_treasury_withdraw'));

  select coalesce(sum(pt.amount), 0)::numeric(14,2)
  into v_balance
  from public.platform_treasury pt;

  if v_amount > v_balance then
    raise exception 'Nominal penarikan melebihi saldo kas admin tersedia.';
  end if;

  insert into public.platform_treasury (
    entry_type,
    gross_sale_amount,
    amount,
    bank_name,
    account_number,
    account_holder,
    description,
    created_by
  )
  values (
    'withdrawal',
    0,
    -v_amount,
    v_bank_name,
    v_account_number,
    v_account_holder,
    v_note,
    v_uid
  )
  returning * into v_entry;

  return v_entry;
end;
$$;

revoke all on function public.withdraw_admin_treasury(numeric, text, text, text, text) from public, anon;
grant execute on function public.withdraw_admin_treasury(numeric, text, text, text, text) to authenticated;

alter table public.platform_treasury enable row level security;
alter table public.platform_treasury no force row level security;

drop policy if exists "platform_treasury_select_admin_only" on public.platform_treasury;
create policy "platform_treasury_select_admin_only"
  on public.platform_treasury
  as permissive
  for select
  to authenticated
  using (public.is_admin_user());

drop policy if exists "platform_treasury_insert_admin_only" on public.platform_treasury;
create policy "platform_treasury_insert_admin_only"
  on public.platform_treasury
  as permissive
  for insert
  to authenticated
  with check (public.is_admin_user());

drop policy if exists "platform_treasury_update_admin_only" on public.platform_treasury;
create policy "platform_treasury_update_admin_only"
  on public.platform_treasury
  as permissive
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists "platform_treasury_delete_admin_only" on public.platform_treasury;
create policy "platform_treasury_delete_admin_only"
  on public.platform_treasury
  as permissive
  for delete
  to authenticated
  using (public.is_admin_user());

revoke all on public.platform_treasury from public, anon;
grant select, insert on public.platform_treasury to authenticated;

-- ---------------------------------------------------------------------
-- 4. RPC MANAJEMEN PENGGUNA ADMIN (`admin_set_user_active` & `admin_delete_user`)
-- ---------------------------------------------------------------------
create or replace function public.admin_set_user_active(
  p_user_id uuid,
  p_is_active boolean
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_id uuid := auth.uid();
  v_target public.profiles;
  v_active boolean := coalesce(p_is_active, false);
begin
  if v_admin_id is null or not public.is_admin_user() then
    raise exception 'Aksi ini hanya diperbolehkan untuk pengelola.';
  end if;

  if p_user_id is null then
    raise exception 'Akun pengguna tidak valid.';
  end if;

  if p_user_id = v_admin_id then
    raise exception 'Anda tidak dapat menonaktifkan akun admin Anda sendiri.';
  end if;

  select *
  into v_target
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'Pengguna tidak ditemukan.';
  end if;

  if v_target.role = 'admin' then
    raise exception 'Akun admin lain tidak dapat dinonaktifkan.';
  end if;

  update public.profiles
  set
    is_active = v_active,
    updated_at = now()
  where id = p_user_id
  returning * into v_target;

  update auth.users
  set banned_until = case
    when v_active then null
    else '2999-12-31 00:00:00+00'::timestamptz
  end
  where id = p_user_id;

  return v_target;
end;
$$;

revoke all on function public.admin_set_user_active(uuid, boolean) from public, anon;
grant execute on function public.admin_set_user_active(uuid, boolean) to authenticated;

create or replace function public.admin_delete_user(
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_id uuid := auth.uid();
  v_target public.profiles;
begin
  if v_admin_id is null or not public.is_admin_user() then
    raise exception 'Aksi ini hanya diperbolehkan untuk pengelola.';
  end if;

  if p_user_id is null then
    raise exception 'Akun pengguna tidak valid.';
  end if;

  if p_user_id = v_admin_id then
    raise exception 'Anda tidak dapat menghapus akun admin Anda sendiri.';
  end if;

  select *
  into v_target
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'Pengguna tidak ditemukan.';
  end if;

  if v_target.role = 'admin' then
    raise exception 'Akun admin lain tidak dapat dihapus.';
  end if;

  -- Kosongkan referensi audit nullable agar catatan historis tetap terjaga
  update public.assets set reviewed_by = null where reviewed_by = p_user_id;
  update public.payout_requests set processed_by = null where processed_by = p_user_id;
  update public.platform_treasury set created_by = null where created_by = p_user_id;
  update public.platform_settings set updated_by = null where updated_by = p_user_id;

  -- Bersihkan baris turunan dengan urutan FK yang aman
  delete from public.asset_reviews
  where buyer_id = p_user_id
     or asset_id in (select id from public.assets where seller_id = p_user_id);

  delete from public.seller_ledgers
  where seller_id = p_user_id
     or order_item_id in (
       select oi.id
       from public.order_items oi
       where oi.seller_id = p_user_id
          or oi.order_id in (select o.id from public.orders o where o.buyer_id = p_user_id)
          or oi.asset_id in (select a.id from public.assets a where a.seller_id = p_user_id)
     );

  delete from public.payout_requests where seller_id = p_user_id;

  delete from public.order_items
  where seller_id = p_user_id
     or order_id in (select o.id from public.orders o where o.buyer_id = p_user_id)
     or asset_id in (select a.id from public.assets a where a.seller_id = p_user_id);

  delete from public.orders where buyer_id = p_user_id;
  delete from public.assets where seller_id = p_user_id;
  delete from public.profiles where id = p_user_id;
  delete from auth.users where id = p_user_id;
end;
$$;

revoke all on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5. AKTIVASI SUPABASE REALTIME (`platform_settings`, `platform_treasury`, `profiles`)
-- ---------------------------------------------------------------------
do $$
declare
  v_tables text[] := array['platform_settings', 'platform_treasury', 'profiles'];
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array v_tables loop
      if exists (
        select 1
        from pg_tables
        where schemaname = 'public'
          and tablename = v_table
      )
      and not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end;
$$;

commit;
