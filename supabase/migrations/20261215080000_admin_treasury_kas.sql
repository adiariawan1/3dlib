-- =====================================================================
-- 3DLib. — Kas Admin (Platform Treasury — Potongan Layanan 10%)
-- Mencakup:
--   1. Helper `is_admin_user()` (SECURITY DEFINER, idempoten)
--   2. Tabel `public.platform_treasury` + indeks `(created_at desc)` & `(order_id)`
--   3. Trigger `on_order_paid_treasury` (otomatis mencatat setiap potongan
--      layanan 10% dari `order_items` saat pesanan berstatus `paid`)
--   4. Backfill idempoten untuk seluruh pesanan `paid` yang sudah ada
--   5. RPC `SECURITY DEFINER` `public.withdraw_admin_treasury(p_amount, p_note)`
--      dengan advisory lock anti-overdraft khusus admin
--   6. RLS khusus admin (`ENABLE` + `NO FORCE ROW LEVEL SECURITY`) & GRANT
--   7. Publikasi `supabase_realtime` untuk `public.platform_treasury`
--
-- Jalankan di Supabase SQL Editor atau `supabase db push`.
-- 100% idempoten — aman dijalankan berulang kali.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. PASTIKAN HELPER `is_admin_user()` TERSEDIA & AMAN UNTUK `anon`
--    (Selalu mengembalikan `false` bila `auth.uid()` NULL; diberi hak
--     EXECUTE ke `anon, authenticated` agar tidak pernah memicu 42501.)
-- ---------------------------------------------------------------------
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

revoke all on function public.is_admin_user() from public;
grant execute on function public.is_admin_user() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 1b. PERBAIKAN RLS SELECT `public.assets` UNTUK PENGUNJUNG (`anon`)
--     Memisahkan policy publik (`status = 'published'` tanpa memanggil
--     `is_admin_user()`) dari policy pemilik/admin (`authenticated`) agar
--     katalog tamu selalu tampil tanpa error 401/42501.
-- ---------------------------------------------------------------------
alter table public.assets enable row level security;
alter table public.assets no force row level security;

drop policy if exists "assets_select_public_or_owner_or_admin" on public.assets;
drop policy if exists "assets_select_published_public" on public.assets;
create policy "assets_select_published_public"
  on public.assets
  as permissive
  for select
  to anon, authenticated
  using (status = 'published');

drop policy if exists "assets_select_owner_or_admin" on public.assets;
create policy "assets_select_owner_or_admin"
  on public.assets
  as permissive
  for select
  to authenticated
  using (
    seller_id = (select auth.uid())
    or public.is_admin_user()
  );

grant select on public.assets to anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. TABEL `public.platform_treasury`
-- ---------------------------------------------------------------------
create table if not exists public.platform_treasury (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid references public.orders (id) on delete set null,
  order_item_id     uuid unique references public.order_items (id) on delete set null,
  entry_type        text not null check (entry_type in ('platform_fee', 'withdrawal', 'adjustment')),
  gross_sale_amount numeric(14,2) not null default 0,
  amount            numeric(14,2) not null,
  description       text,
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now()
);

create index if not exists platform_treasury_created_at_idx
  on public.platform_treasury (created_at desc);

create index if not exists platform_treasury_order_id_idx
  on public.platform_treasury (order_id);

-- ---------------------------------------------------------------------
-- 3. TRIGGER `on_order_paid_treasury`
--    Mencatat setiap potongan 10% (`order_items.platform_fee`) ke Kas Admin
--    otomatis saat pesanan berstatus `paid`.
-- ---------------------------------------------------------------------
create or replace function public.handle_order_paid_treasury()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.platform_treasury (
    order_id,
    order_item_id,
    entry_type,
    gross_sale_amount,
    amount,
    description
  )
  select
    new.id,
    oi.id,
    'platform_fee',
    round(coalesce(oi.price_at_purchase, 0)::numeric, 2),
    round(coalesce(oi.platform_fee, 0)::numeric, 2),
    'Potongan layanan 10% dari pesanan ' || new.order_code
  from public.order_items oi
  where oi.order_id = new.id
    and coalesce(oi.platform_fee, 0) > 0
  on conflict (order_item_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_order_paid_treasury on public.orders;
create trigger on_order_paid_treasury
  after update on public.orders
  for each row
  when (new.status = 'paid' and old.status is distinct from 'paid')
  execute function public.handle_order_paid_treasury();

-- ---------------------------------------------------------------------
-- 4. BACKFILL IDEMPOTEN UNTUK PESANAN `paid` YANG SUDAH ADA
-- ---------------------------------------------------------------------
insert into public.platform_treasury (
  order_id,
  order_item_id,
  entry_type,
  gross_sale_amount,
  amount,
  description,
  created_at
)
select
  o.id,
  oi.id,
  'platform_fee',
  round(coalesce(oi.price_at_purchase, 0)::numeric, 2),
  round(coalesce(oi.platform_fee, 0)::numeric, 2),
  'Potongan layanan 10% dari pesanan ' || o.order_code,
  coalesce(o.paid_at, o.created_at, now())
from public.orders o
join public.order_items oi on oi.order_id = o.id
where o.status = 'paid'
  and coalesce(oi.platform_fee, 0) > 0
on conflict (order_item_id) do nothing;

-- ---------------------------------------------------------------------
-- 5. RPC PENARIKAN KAS ADMIN (`withdraw_admin_treasury`)
--    - Khusus admin (`is_admin_user()`).
--    - Menggunakan advisory lock transaksi agar tidak terjadi overdraft ganda.
-- ---------------------------------------------------------------------
create or replace function public.withdraw_admin_treasury(
  p_amount numeric,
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
    description,
    created_by
  )
  values (
    'withdrawal',
    0,
    -v_amount,
    left(coalesce(nullif(trim(p_note), ''), 'Penarikan kas admin'), 500),
    v_uid
  )
  returning * into v_entry;

  return v_entry;
end;
$$;

revoke all on function public.withdraw_admin_treasury(numeric, text) from public, anon;
grant execute on function public.withdraw_admin_treasury(numeric, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY KHUSUS ADMIN & GRANT
-- ---------------------------------------------------------------------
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
-- 7. AKTIVASI SUPABASE REALTIME UNTUK `public.platform_treasury`
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
  and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'platform_treasury'
  ) then
    alter publication supabase_realtime add table public.platform_treasury;
  end if;
end;
$$;

commit;
