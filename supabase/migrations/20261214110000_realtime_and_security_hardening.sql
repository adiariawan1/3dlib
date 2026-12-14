-- =====================================================================
-- 3DLib. — Realtime Publication & Security Hardening Migration
-- Mencakup:
--   1. Helper RBAC & Server-Context (idempoten)
--   2. Aktivasi publikasi `supabase_realtime` secara aman & idempoten:
--      assets, categories, orders, order_items, payout_requests,
--      seller_ledgers, asset_reviews
--   3. Proteksi eskalasi peran pada `profiles`
--   4. Hardening moderasi `assets` (cegah seller self-publish ke 'published',
--      kunci kolom `reviewed_by` & `rejection_reason` khusus Moderator Admin)
--   5. Hardening integritas `orders` & `order_items` (verifikasi harga &
--      seller_id asli dari aset 'published', cegah pembelian aset sendiri,
--      sinkronisasi otomatis total_amount pesanan, cegah manipulasi status)
--   6. Hardening `payout_requests` & `seller_ledgers` (validasi amount > 0,
--      seller_id = auth.uid(), cek saldo tersedia, cegah proses ganda &
--      cegah manipulasi buku besar langsung oleh non-admin)
--   7. Hardening `categories` (tulis khusus Moderator Admin)
--
-- Jalankan di Supabase SQL Editor atau `supabase db push`.
-- 100% idempoten — aman dijalankan berulang kali tanpa error duplikat.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. HELPER RBAC (SECURITY DEFINER, idempoten)
-- ---------------------------------------------------------------------
create or replace function public.is_seller_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role in ('seller', 'admin')
  );
$$;

create or replace function public.is_admin_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
  );
$$;

revoke all on function public.is_seller_or_admin() from public, anon;
grant execute on function public.is_seller_or_admin() to authenticated;

revoke all on function public.is_admin_user() from public, anon;
grant execute on function public.is_admin_user() to authenticated;

-- ---------------------------------------------------------------------
-- 2. AKTIVASI SUPABASE REALTIME SECARA IDEMPOTEN
--    Menambahkan 7 tabel utama ke publikasi `supabase_realtime` dengan
--    pengecekan `pg_publication_tables` agar aman dijalankan ulang.
-- ---------------------------------------------------------------------
do $$
declare
  v_tables text[] := array[
    'assets',
    'categories',
    'orders',
    'order_items',
    'payout_requests',
    'seller_ledgers',
    'asset_reviews'
  ];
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

-- ---------------------------------------------------------------------
-- 3. PROTEKSI ESKALASI PERAN PADA `profiles`
--    Pengguna non-admin tidak dapat mengubah kolom `role` atau `is_active`.
-- ---------------------------------------------------------------------
create or replace function public.enforce_profile_security_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_caller_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_is_trusted_server boolean := v_caller_role = 'service_role'
    or (v_caller_role = '' and session_user in ('postgres', 'supabase_admin'));
  v_is_admin boolean := public.is_admin_user();
  v_allow_seller_upgrade boolean :=
    coalesce(current_setting('app.allow_seller_upgrade', true), '') = 'on'
    and old.role = 'buyer'
    and new.role = 'seller';
begin
  if not v_is_trusted_server and not v_is_admin then
    if new.role is distinct from old.role and not v_allow_seller_upgrade then
      raise exception 'Hanya Moderator Admin yang dapat mengubah peran akun.';
    end if;
    if new.is_active is distinct from old.is_active then
      raise exception 'Hanya Moderator Admin yang dapat mengubah status aktif akun.';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists on_profiles_security_guard on public.profiles;
create trigger on_profiles_security_guard
  before update on public.profiles
  for each row execute function public.enforce_profile_security_guard();

-- ---------------------------------------------------------------------
-- 4. HARDENING MODERASI & RLS PADA `assets`
--    - Non-admin kreator hanya boleh menyimpan status 'draft' atau 'pending_review'.
--    - Hanya Moderator Admin yang dapat menetapkan status 'published' / 'rejected'
--      serta mengisi `reviewed_by` & `rejection_reason`.
--    - Menggunakan policy AS RESTRICTIVE + trigger agar menutup celah
--      meski ada policy permisif lama di database.
-- ---------------------------------------------------------------------
create or replace function public.enforce_asset_moderation_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_is_trusted_server boolean := current_user in ('postgres', 'supabase_admin', 'service_role');
  v_is_admin boolean := public.is_admin_user();
begin
  if new.price is null or new.price < 0 then
    raise exception 'Harga aset harus bernilai minimal 0.';
  end if;

  if not v_is_trusted_server and not v_is_admin then
    if tg_op = 'INSERT' then
      if auth.uid() is null or new.seller_id <> auth.uid() then
        raise exception 'seller_id harus sesuai dengan akun kreator yang masuk.';
      end if;
      if not public.is_seller_or_admin() then
        raise exception 'Hanya akun Kreator Studio atau Admin yang dapat mengunggah aset.';
      end if;
      if new.status not in ('draft', 'pending_review') then
        raise exception 'Kreator tidak dapat memublikasikan aset secara langsung. Status awal harus draft atau pending_review.';
      end if;
      new.reviewed_by := null;
      new.rejection_reason := null;
    elsif tg_op = 'UPDATE' then
      if auth.uid() is null or old.seller_id <> auth.uid() then
        raise exception 'Anda hanya dapat mengubah aset milik studio Anda sendiri.';
      end if;
      if new.seller_id is distinct from old.seller_id then
        raise exception 'Pemilik aset tidak dapat diubah.';
      end if;
      if new.status not in ('draft', 'pending_review') then
        raise exception 'Hanya Moderator Admin yang dapat menetapkan status aset menjadi published atau rejected.';
      end if;
      if new.reviewed_by is not null and new.reviewed_by is distinct from old.reviewed_by then
        raise exception 'Kolom reviewed_by hanya dapat diubah oleh Moderator Admin.';
      end if;
      if new.rejection_reason is not null and new.rejection_reason is distinct from old.rejection_reason then
        raise exception 'Kolom rejection_reason hanya dapat diubah oleh Moderator Admin.';
      end if;
      new.reviewed_by := null;
      new.rejection_reason := null;
    end if;
  elsif v_is_admin then
    if new.status = 'published' then
      new.rejection_reason := null;
      new.reviewed_by := coalesce(new.reviewed_by, auth.uid());
    elsif new.status = 'rejected' then
      if nullif(trim(coalesce(new.rejection_reason, '')), '') is null then
        raise exception 'Alasan penolakan wajib diisi saat menolak aset.';
      end if;
      new.rejection_reason := trim(new.rejection_reason);
      new.reviewed_by := coalesce(new.reviewed_by, auth.uid());
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists on_assets_security_guard on public.assets;
create trigger on_assets_security_guard
  before insert or update on public.assets
  for each row execute function public.enforce_asset_moderation_guard();

alter table public.assets enable row level security;

drop policy if exists "assets_restrict_insert_moderation" on public.assets;
create policy "assets_restrict_insert_moderation"
  on public.assets
  as restrictive
  for insert
  to authenticated
  with check (
    public.is_admin_user()
    or (
      seller_id = (select auth.uid())
      and public.is_seller_or_admin()
      and status in ('draft', 'pending_review')
      and reviewed_by is null
      and price >= 0
    )
  );

drop policy if exists "assets_restrict_update_moderation" on public.assets;
create policy "assets_restrict_update_moderation"
  on public.assets
  as restrictive
  for update
  to authenticated
  using (
    public.is_admin_user()
    or seller_id = (select auth.uid())
  )
  with check (
    public.is_admin_user()
    or (
      seller_id = (select auth.uid())
      and status in ('draft', 'pending_review')
      and reviewed_by is null
      and price >= 0
    )
  );

-- ---------------------------------------------------------------------
-- 5. HARDENING `orders` & `order_items`
--    - Cegah manipulasi harga/seller_id dari state keranjang klien.
--    - Cegah pembelian aset yang belum berstatus 'published'.
--    - Cegah kreator membeli aset miliknya sendiri.
--    - Cegah klien menandai pesanan 'paid' langsung tanpa RPC pembayaran.
--    - Sinkronkan `orders.total_amount` & `orders.platform_fee_total`
--      otomatis dari baris `order_items` yang telah terverifikasi.
-- ---------------------------------------------------------------------
create or replace function public.enforce_order_security_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_is_trusted_server boolean := current_user in ('postgres', 'supabase_admin', 'service_role');
  v_is_admin boolean := public.is_admin_user();
begin
  if new.total_amount is null or new.total_amount < 0 then
    raise exception 'Total pesanan tidak valid.';
  end if;
  if new.platform_fee_total is null or new.platform_fee_total < 0 then
    raise exception 'Biaya platform pesanan tidak valid.';
  end if;

  if not v_is_trusted_server and not v_is_admin then
    if tg_op = 'INSERT' then
      if auth.uid() is null or new.buyer_id <> auth.uid() then
        raise exception 'buyer_id pesanan harus sesuai dengan akun yang masuk.';
      end if;
      if new.status <> 'pending' then
        raise exception 'Pesanan baru harus diawali dengan status pending.';
      end if;
      new.paid_at := null;
      new.payment_gateway_ref := null;
    elsif tg_op = 'UPDATE' then
      raise exception 'Status dan nominal pesanan hanya dapat diperbarui melalui proses pembayaran resmi.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_orders_security_guard on public.orders;
create trigger on_orders_security_guard
  before insert or update on public.orders
  for each row execute function public.enforce_order_security_guard();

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
  v_is_admin boolean := public.is_admin_user();
  v_order record;
  v_asset record;
  v_expected_fee numeric;
begin
  -- Fungsi ini SECURITY DEFINER agar dapat memverifikasi baris `assets` & `orders`
  -- secara konsisten; deteksi panggilan klien melalui claim role JWT + auth.uid().
  if v_caller_role = 'anon' then
    raise exception 'Autentikasi diperlukan untuk mengakses item pesanan.';
  end if;

  if tg_op = 'UPDATE' then
    if not v_is_trusted_server and not v_is_admin then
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

  v_expected_fee := round(v_asset.price * 0.10);
  new.seller_id := v_asset.seller_id;
  new.price_at_purchase := v_asset.price;
  new.platform_fee := v_expected_fee;
  new.seller_net_amount := v_asset.price - v_expected_fee;
  new.download_count := 0;

  return new;
end;
$$;

drop trigger if exists on_order_items_integrity_guard on public.order_items;
create trigger on_order_items_integrity_guard
  before insert or update on public.order_items
  for each row execute function public.enforce_order_item_integrity();

create or replace function public.sync_order_totals_from_items()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid := coalesce(new.order_id, old.order_id);
  v_total numeric;
  v_fee numeric;
begin
  select
    coalesce(sum(oi.price_at_purchase), 0),
    coalesce(sum(oi.platform_fee), 0)
  into v_total, v_fee
  from public.order_items oi
  where oi.order_id = v_order_id;

  update public.orders
  set
    total_amount = v_total,
    platform_fee_total = v_fee
  where id = v_order_id
    and status = 'pending';

  return null;
end;
$$;

drop trigger if exists on_order_items_sync_order_totals on public.order_items;
create trigger on_order_items_sync_order_totals
  after insert or delete on public.order_items
  for each row execute function public.sync_order_totals_from_items();

-- Perkuat simulate_order_payment agar menolak pesanan kosong tanpa order_items
create or replace function public.simulate_order_payment(
  p_order_id uuid,
  p_payment_method text default 'QRIS Simulasi'
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders;
  v_item_count int;
  v_verified_total numeric;
  v_verified_fee numeric;
begin
  if v_uid is null then
    raise exception 'Anda harus masuk untuk menyelesaikan pembayaran.';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Pesanan tidak ditemukan.';
  end if;

  if v_order.buyer_id <> v_uid and not public.is_admin_user() then
    raise exception 'Anda tidak memiliki izin membayar pesanan ini.';
  end if;

  if v_order.status = 'paid' then
    return v_order;
  end if;

  if v_order.status <> 'pending' then
    raise exception 'Pesanan berstatus % tidak dapat dibayar.', v_order.status;
  end if;

  select
    count(*)::int,
    coalesce(sum(oi.price_at_purchase), 0),
    coalesce(sum(oi.platform_fee), 0)
  into v_item_count, v_verified_total, v_verified_fee
  from public.order_items oi
  where oi.order_id = p_order_id;

  if v_item_count = 0 then
    raise exception 'Pesanan tidak memiliki item aset yang valid untuk dibayar.';
  end if;

  update public.orders
  set
    total_amount = v_verified_total,
    platform_fee_total = v_verified_fee,
    status = 'paid',
    payment_method = coalesce(nullif(trim(p_payment_method), ''), v_order.payment_method, 'QRIS Simulasi'),
    payment_gateway_ref = 'SIM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
    paid_at = now()
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.simulate_order_payment(uuid, text) from public, anon;
grant execute on function public.simulate_order_payment(uuid, text) to authenticated;

alter table public.orders enable row level security;

drop policy if exists "orders_restrict_insert_pending" on public.orders;
create policy "orders_restrict_insert_pending"
  on public.orders
  as restrictive
  for insert
  to authenticated
  with check (
    public.is_admin_user()
    or (
      buyer_id = (select auth.uid())
      and status = 'pending'
      and paid_at is null
      and total_amount >= 0
      and platform_fee_total >= 0
    )
  );

alter table public.order_items enable row level security;

drop policy if exists "order_items_restrict_insert_verified" on public.order_items;
create policy "order_items_restrict_insert_verified"
  on public.order_items
  as restrictive
  for insert
  to authenticated
  with check (
    public.is_admin_user()
    or (
      exists (
        select 1
        from public.orders o
        where o.id = order_id
          and o.buyer_id = (select auth.uid())
          and o.status = 'pending'
      )
      and exists (
        select 1
        from public.assets a
        where a.id = asset_id
          and a.status = 'published'
          and a.seller_id = order_items.seller_id
          and a.seller_id <> (select auth.uid())
          and a.price = order_items.price_at_purchase
      )
    )
  );

-- ---------------------------------------------------------------------
-- 6. HARDENING `payout_requests` & `seller_ledgers`
--    - Validasi amount > 0, seller_id = auth.uid(), saldo tersedia cukup,
--      dan status awal wajib 'pending'.
--    - Hanya Moderator Admin yang dapat memproses (approve/paid/reject)
--      serta mencegah pengajuan yang sudah 'paid'/'rejected' diproses ulang.
--    - Cegah non-admin menulis langsung ke `seller_ledgers`.
-- ---------------------------------------------------------------------
create or replace function public.enforce_payout_security_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_is_trusted_server boolean := v_caller_role = 'service_role'
    or (v_caller_role = '' and session_user in ('postgres', 'supabase_admin'));
  v_is_admin boolean := public.is_admin_user();
  v_ledger_balance numeric;
  v_pending_payouts numeric;
  v_available numeric;
begin
  if v_caller_role = 'anon' then
    raise exception 'Autentikasi diperlukan untuk mengelola pengajuan pencairan.';
  end if;

  if tg_op = 'INSERT' then
    if new.amount is null or new.amount <= 0 then
      raise exception 'Nominal pencairan harus lebih besar dari nol.';
    end if;
    if nullif(trim(coalesce(new.bank_name, '')), '') is null
      or nullif(trim(coalesce(new.account_number, '')), '') is null
      or nullif(trim(coalesce(new.account_holder, '')), '') is null
    then
      raise exception 'Informasi bank, nomor rekening, dan nama pemilik rekening wajib diisi.';
    end if;

    if not v_is_trusted_server then
      if auth.uid() is null or new.seller_id <> auth.uid() then
        raise exception 'seller_id pencairan harus sesuai dengan akun kreator yang masuk.';
      end if;
      if not public.is_seller_or_admin() then
        raise exception 'Hanya Kreator Studio atau Admin yang dapat mengajukan pencairan.';
      end if;
      if new.status <> 'pending' then
        raise exception 'Pengajuan pencairan baru harus berstatus pending.';
      end if;
      new.processed_by := null;
      new.processed_at := null;
      new.admin_note := null;
    end if;

    -- Verifikasi saldo tersedia kreator di sisi server
    select coalesce(sum(sl.net_amount), 0)
    into v_ledger_balance
    from public.seller_ledgers sl
    where sl.seller_id = new.seller_id;

    select coalesce(sum(pr.amount), 0)
    into v_pending_payouts
    from public.payout_requests pr
    where pr.seller_id = new.seller_id
      and pr.status in ('pending', 'approved');

    v_available := greatest(0, v_ledger_balance - v_pending_payouts);
    if new.amount > v_available then
      raise exception 'Nominal pencairan melebihi saldo tersedia kreator.';
    end if;

    new.bank_name := trim(new.bank_name);
    new.account_number := trim(new.account_number);
    new.account_holder := trim(new.account_holder);
    return new;
  elsif tg_op = 'UPDATE' then
    if not v_is_trusted_server and not v_is_admin then
      raise exception 'Hanya Moderator Admin yang dapat memproses pengajuan pencairan.';
    end if;
    if old.status in ('paid', 'rejected') then
      raise exception 'Pengajuan pencairan yang sudah lunas atau ditolak tidak dapat diubah kembali.';
    end if;
    if new.seller_id is distinct from old.seller_id or new.amount is distinct from old.amount then
      raise exception 'Kreator dan nominal pencairan tidak dapat diubah saat pemrosesan.';
    end if;
    if new.status in ('approved', 'paid', 'rejected') and auth.uid() is not null then
      new.processed_by := coalesce(new.processed_by, auth.uid());
      new.processed_at := coalesce(new.processed_at, now());
    end if;
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists on_payout_requests_security_guard on public.payout_requests;
create trigger on_payout_requests_security_guard
  before insert or update on public.payout_requests
  for each row execute function public.enforce_payout_security_guard();

alter table public.payout_requests enable row level security;

drop policy if exists "payout_requests_restrict_insert_seller" on public.payout_requests;
create policy "payout_requests_restrict_insert_seller"
  on public.payout_requests
  as restrictive
  for insert
  to authenticated
  with check (
    seller_id = (select auth.uid())
    and public.is_seller_or_admin()
    and amount > 0
    and status = 'pending'
    and processed_by is null
    and processed_at is null
  );

drop policy if exists "payout_requests_restrict_update_admin" on public.payout_requests;
create policy "payout_requests_restrict_update_admin"
  on public.payout_requests
  as restrictive
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

alter table public.seller_ledgers enable row level security;

drop policy if exists "seller_ledgers_restrict_write_admin" on public.seller_ledgers;
create policy "seller_ledgers_restrict_write_admin"
  on public.seller_ledgers
  as restrictive
  for insert
  to authenticated
  with check (public.is_admin_user());

drop policy if exists "seller_ledgers_restrict_update_admin" on public.seller_ledgers;
create policy "seller_ledgers_restrict_update_admin"
  on public.seller_ledgers
  as restrictive
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists "seller_ledgers_restrict_delete_admin" on public.seller_ledgers;
create policy "seller_ledgers_restrict_delete_admin"
  on public.seller_ledgers
  as restrictive
  for delete
  to authenticated
  using (public.is_admin_user());

-- ---------------------------------------------------------------------
-- 7. HARDENING `categories` (tulis khusus Moderator Admin)
-- ---------------------------------------------------------------------
alter table public.categories enable row level security;

drop policy if exists "categories_restrict_insert_admin" on public.categories;
create policy "categories_restrict_insert_admin"
  on public.categories
  as restrictive
  for insert
  to authenticated
  with check (public.is_admin_user());

drop policy if exists "categories_restrict_update_admin" on public.categories;
create policy "categories_restrict_update_admin"
  on public.categories
  as restrictive
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists "categories_restrict_delete_admin" on public.categories;
create policy "categories_restrict_delete_admin"
  on public.categories
  as restrictive
  for delete
  to authenticated
  using (public.is_admin_user());

commit;
