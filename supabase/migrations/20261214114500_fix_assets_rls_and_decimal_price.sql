-- =====================================================================
-- 3DLib. — Fix RLS `assets` (Upload/Edit/Delete Seller & Admin) +
--          Dukungan Harga Desimal/Double (`numeric(14,2)`)
-- Mencakup:
--   1. Helper RBAC `is_seller_or_admin()` & `is_admin_user()` (SECURITY DEFINER)
--      yang selaras dengan migrasi 110000 & 113000.
--   2. Pembaruan kolom moneter dari integer/bigint/smallint -> numeric(14,2)
--      secara idempoten (aman jika kolom sudah numeric/double precision).
--   3. Kebijakan RLS PERMISSIVE + RESTRICTIVE lengkap pada `public.assets`
--      agar kreator dapat mengunggah (`pending_review`/`draft`), melihat
--      hasil `.insert().select()`, mengubah, dan menghapus asetnya sendiri,
--      serta Admin dapat memoderasi (`published`/`rejected`).
--   4. Penyelarasan ulang policy restrictive pada `orders`, `order_items`,
--      dan `payout_requests` + pembulatan biaya platform 2 desimal pada
--      `enforce_order_item_integrity()`.
--   5. GRANT eksplisit untuk `anon` & `authenticated` pada `public.assets`.
--
-- Jalankan di Supabase SQL Editor atau `supabase db push`.
-- 100% idempoten — aman dijalankan berulang kali.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. HELPER RBAC (SECURITY DEFINER, selaras dengan 110000 & 113000)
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
-- 2. LEPAS SEMENTARA POLICY YANG MERUJUK KOLOM MONETER SEBELUM ALTER TYPE
--    (PostgreSQL melarang ALTER COLUMN TYPE saat kolom dipakai di policy;
--     semua policy dibangun kembali secara utuh di Bagian 4 & 5 dalam
--     transaksi yang sama).
-- ---------------------------------------------------------------------
drop policy if exists "assets_select_public_or_owner_or_admin" on public.assets;
drop policy if exists "assets_select_published_public" on public.assets;
drop policy if exists "assets_select_owner_or_admin" on public.assets;
drop policy if exists "assets_insert_seller_or_admin" on public.assets;
drop policy if exists "assets_update_owner_or_admin" on public.assets;
drop policy if exists "assets_delete_owner_or_admin" on public.assets;
drop policy if exists "assets_restrict_insert_moderation" on public.assets;
drop policy if exists "assets_restrict_update_moderation" on public.assets;

drop policy if exists "orders_restrict_insert_pending" on public.orders;
drop policy if exists "order_items_restrict_insert_verified" on public.order_items;
drop policy if exists "payout_requests_restrict_insert_seller" on public.payout_requests;

-- ---------------------------------------------------------------------
-- 3. DUKUNGAN HARGA DESIMAL / DOUBLE (`numeric(14,2)`) SECARA IDEMPOTEN
--    Mengubah kolom bertipe integer/bigint/smallint ke numeric(14,2);
--    kolom yang sudah numeric atau double precision dibiarkan utuh.
-- ---------------------------------------------------------------------
do $$
declare
  v_targets text[][] := array[
    array['assets', 'price'],
    array['orders', 'total_amount'],
    array['orders', 'platform_fee_total'],
    array['order_items', 'price_at_purchase'],
    array['order_items', 'platform_fee'],
    array['order_items', 'seller_net_amount'],
    array['seller_ledgers', 'gross_amount'],
    array['seller_ledgers', 'platform_fee'],
    array['seller_ledgers', 'net_amount'],
    array['payout_requests', 'amount']
  ];
  v_pair text[];
  v_table text;
  v_column text;
  v_data_type text;
begin
  foreach v_pair slice 1 in array v_targets loop
    v_table := v_pair[1];
    v_column := v_pair[2];

    select c.data_type
    into v_data_type
    from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = v_table
      and c.column_name = v_column;

    if v_data_type in ('smallint', 'integer', 'bigint') then
      execute format(
        'alter table public.%I alter column %I type numeric(14,2) using %I::numeric(14,2)',
        v_table,
        v_column,
        v_column
      );
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. KEBIJAKAN RLS LENGKAP (PERMISSIVE + RESTRICTIVE) PADA `public.assets`
--    Memastikan Kreator dapat mengunggah (`pending_review`/`draft`),
--    membaca kembali baris yang baru diunggah (RETURNING *), mengedit,
--    dan menghapus asetnya, sementara publik hanya melihat `published`
--    dan Admin memiliki akses penuh moderasi.
-- ---------------------------------------------------------------------
alter table public.assets enable row level security;
alter table public.assets no force row level security;

create policy "assets_select_published_public"
  on public.assets
  as permissive
  for select
  to anon, authenticated
  using (status = 'published');

create policy "assets_select_owner_or_admin"
  on public.assets
  as permissive
  for select
  to authenticated
  using (
    seller_id = (select auth.uid())
    or public.is_admin_user()
  );

create policy "assets_insert_seller_or_admin"
  on public.assets
  as permissive
  for insert
  to authenticated
  with check (
    seller_id = (select auth.uid())
    and public.is_seller_or_admin()
    and (
      public.is_admin_user()
      or (
        status in ('draft', 'pending_review')
        and reviewed_by is null
        and price >= 0
      )
    )
  );

create policy "assets_update_owner_or_admin"
  on public.assets
  as permissive
  for update
  to authenticated
  using (
    (seller_id = (select auth.uid()) and public.is_seller_or_admin())
    or public.is_admin_user()
  )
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

create policy "assets_delete_owner_or_admin"
  on public.assets
  as permissive
  for delete
  to authenticated
  using (
    (seller_id = (select auth.uid()) and public.is_seller_or_admin())
    or public.is_admin_user()
  );

-- Selaraskan policy restrictive dari 110000 agar tidak menolak upload seller yang sah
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

grant select on public.assets to anon, authenticated;
grant insert, update, delete on public.assets to authenticated;

-- ---------------------------------------------------------------------
-- 5. BANGUN ULANG POLICY RESTRICTIVE `orders`, `order_items`, `payout_requests`
--    + PERBARUI PEMBULATAN BIAYA PLATFORM 2 DESIMAL DI `enforce_order_item_integrity`
-- ---------------------------------------------------------------------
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
  v_price numeric(14,2);
  v_expected_fee numeric(14,2);
begin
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

  v_price := round(v_asset.price::numeric, 2);
  v_expected_fee := round(v_price * 0.10, 2);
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

commit;
