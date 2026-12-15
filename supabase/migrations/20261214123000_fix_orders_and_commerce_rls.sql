-- =====================================================================
-- 3DLib. — Fix RLS Commerce End-to-End (`orders`, `order_items`,
--          `payout_requests`, `seller_ledgers`, `profiles`, `categories`)
--
-- Akar Masalah:
--   Migrasi 110000 mengaktifkan RLS dan memasang policy `AS RESTRICTIVE`
--   pada tabel commerce tanpa memastikan policy `AS PERMISSIVE` tersedia.
--   Di PostgreSQL, policy `AS RESTRICTIVE` tidak pernah memberikan akses
--   sendiri — harus ada minimal satu policy `AS PERMISSIVE` yang lolos.
--
-- Mencakup (100% idempoten — aman dijalankan ulang):
--   1. Helper RBAC `is_seller_or_admin()` & `is_admin_user()` (SECURITY DEFINER).
--   2. Policy `AS PERMISSIVE` + `AS RESTRICTIVE` selaras + `GRANT` +
--      `NO FORCE ROW LEVEL SECURITY` (agar RPC SECURITY DEFINER seperti
--      `simulate_order_payment`, `increment_download_count`, dan trigger
--      `on_order_paid` / `sync_order_totals_from_items` selalu berjalan lancar):
--      - `public.orders`          (SELECT owner/admin, INSERT pending buyer, UPDATE admin, DELETE pending owner/admin)
--      - `public.order_items`     (SELECT buyer/seller/admin, INSERT verified published asset, UPDATE/DELETE admin)
--      - `public.payout_requests` (SELECT owner/admin, INSERT pending seller/admin, UPDATE admin)
--      - `public.seller_ledgers`  (SELECT owner/admin, INSERT/UPDATE/DELETE admin — mendukung trigger `on_payout_paid` saat admin klik Lunas)
--      - `public.profiles`        (SELECT public, UPDATE own/admin dengan proteksi trigger `on_profiles_security_guard`)
--      - `public.categories`      (SELECT public, INSERT/UPDATE/DELETE admin)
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
-- 2. `public.orders` — PERMISSIVE + RESTRICTIVE + GRANT
-- ---------------------------------------------------------------------
alter table public.orders enable row level security;
alter table public.orders no force row level security;

drop policy if exists "orders_select_owner_or_admin" on public.orders;
create policy "orders_select_owner_or_admin"
  on public.orders
  as permissive
  for select
  to authenticated
  using (
    buyer_id = (select auth.uid())
    or public.is_admin_user()
  );

drop policy if exists "orders_insert_buyer_or_admin" on public.orders;
create policy "orders_insert_buyer_or_admin"
  on public.orders
  as permissive
  for insert
  to authenticated
  with check (
    public.is_admin_user()
    or (
      buyer_id = (select auth.uid())
      and status = 'pending'
      and paid_at is null
      and payment_gateway_ref is null
      and total_amount >= 0
      and platform_fee_total >= 0
    )
  );

drop policy if exists "orders_update_admin_only" on public.orders;
create policy "orders_update_admin_only"
  on public.orders
  as permissive
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists "orders_delete_pending_owner_or_admin" on public.orders;
create policy "orders_delete_pending_owner_or_admin"
  on public.orders
  as permissive
  for delete
  to authenticated
  using (
    (buyer_id = (select auth.uid()) and status = 'pending')
    or public.is_admin_user()
  );

-- Selaraskan policy restrictive dari 110000 / 114500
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
      and payment_gateway_ref is null
      and total_amount >= 0
      and platform_fee_total >= 0
    )
  );

grant select, insert, update, delete on public.orders to authenticated;

-- ---------------------------------------------------------------------
-- 3. `public.order_items` — PERMISSIVE + RESTRICTIVE + GRANT
-- ---------------------------------------------------------------------
alter table public.order_items enable row level security;
alter table public.order_items no force row level security;

drop policy if exists "order_items_select_buyer_seller_or_admin" on public.order_items;
create policy "order_items_select_buyer_seller_or_admin"
  on public.order_items
  as permissive
  for select
  to authenticated
  using (
    seller_id = (select auth.uid())
    or public.is_admin_user()
    or exists (
      select 1
      from public.orders o
      where o.id = order_items.order_id
        and o.buyer_id = (select auth.uid())
    )
  );

drop policy if exists "order_items_insert_buyer_or_admin" on public.order_items;
create policy "order_items_insert_buyer_or_admin"
  on public.order_items
  as permissive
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

drop policy if exists "order_items_update_admin_only" on public.order_items;
create policy "order_items_update_admin_only"
  on public.order_items
  as permissive
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists "order_items_delete_admin_only" on public.order_items;
create policy "order_items_delete_admin_only"
  on public.order_items
  as permissive
  for delete
  to authenticated
  using (public.is_admin_user());

-- Selaraskan policy restrictive dari 110000 / 114500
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

grant select, insert, update, delete on public.order_items to authenticated;

-- ---------------------------------------------------------------------
-- 4. `public.payout_requests` — PERMISSIVE + RESTRICTIVE + GRANT
-- ---------------------------------------------------------------------
alter table public.payout_requests enable row level security;
alter table public.payout_requests no force row level security;

drop policy if exists "payout_requests_select_owner_or_admin" on public.payout_requests;
create policy "payout_requests_select_owner_or_admin"
  on public.payout_requests
  as permissive
  for select
  to authenticated
  using (
    seller_id = (select auth.uid())
    or public.is_admin_user()
  );

drop policy if exists "payout_requests_insert_seller_or_admin" on public.payout_requests;
create policy "payout_requests_insert_seller_or_admin"
  on public.payout_requests
  as permissive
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

drop policy if exists "payout_requests_update_admin_only" on public.payout_requests;
create policy "payout_requests_update_admin_only"
  on public.payout_requests
  as permissive
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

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

grant select, insert, update on public.payout_requests to authenticated;

-- ---------------------------------------------------------------------
-- 5. `public.seller_ledgers` — PERMISSIVE + RESTRICTIVE + GRANT
--    Catatan penting:
--    - `NO FORCE ROW LEVEL SECURITY` memastikan `simulate_order_payment`
--      (SECURITY DEFINER milik postgres) -> trigger `on_order_paid` selalu
--      dapat mencatat entri penjualan tanpa terblokir RLS.
--    - Policy PERMISSIVE `is_admin_user()` untuk INSERT/UPDATE/DELETE
--      memastikan saat Admin menandai payout `paid`, trigger `on_payout_paid`
--      (baik SECURITY INVOKER maupun DEFINER) dapat mencatat potongan saldo,
--      sementara non-admin tetap 100% diblokir dari menulis ke buku besar.
-- ---------------------------------------------------------------------
alter table public.seller_ledgers enable row level security;
alter table public.seller_ledgers no force row level security;

drop policy if exists "seller_ledgers_select_owner_or_admin" on public.seller_ledgers;
create policy "seller_ledgers_select_owner_or_admin"
  on public.seller_ledgers
  as permissive
  for select
  to authenticated
  using (
    seller_id = (select auth.uid())
    or public.is_admin_user()
  );

drop policy if exists "seller_ledgers_insert_admin_only" on public.seller_ledgers;
create policy "seller_ledgers_insert_admin_only"
  on public.seller_ledgers
  as permissive
  for insert
  to authenticated
  with check (public.is_admin_user());

drop policy if exists "seller_ledgers_update_admin_only" on public.seller_ledgers;
create policy "seller_ledgers_update_admin_only"
  on public.seller_ledgers
  as permissive
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists "seller_ledgers_delete_admin_only" on public.seller_ledgers;
create policy "seller_ledgers_delete_admin_only"
  on public.seller_ledgers
  as permissive
  for delete
  to authenticated
  using (public.is_admin_user());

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

grant select, insert, update, delete on public.seller_ledgers to authenticated;

-- ---------------------------------------------------------------------
-- 6. `public.profiles` — PERMISSIVE + GRANT (kolom role/is_active dijaga trigger)
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.profiles no force row level security;

drop policy if exists "profiles_select_public" on public.profiles;
create policy "profiles_select_public"
  on public.profiles
  as permissive
  for select
  to anon, authenticated
  using (true);

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles
  as permissive
  for update
  to authenticated
  using (
    id = (select auth.uid())
    or public.is_admin_user()
  )
  with check (
    id = (select auth.uid())
    or public.is_admin_user()
  );

grant select on public.profiles to anon, authenticated;
grant update on public.profiles to authenticated;

-- ---------------------------------------------------------------------
-- 7. `public.categories` — PERMISSIVE + GRANT (tulis khusus Admin)
-- ---------------------------------------------------------------------
alter table public.categories enable row level security;
alter table public.categories no force row level security;

drop policy if exists "categories_select_public" on public.categories;
create policy "categories_select_public"
  on public.categories
  as permissive
  for select
  to anon, authenticated
  using (true);

drop policy if exists "categories_insert_admin_only" on public.categories;
create policy "categories_insert_admin_only"
  on public.categories
  as permissive
  for insert
  to authenticated
  with check (public.is_admin_user());

drop policy if exists "categories_update_admin_only" on public.categories;
create policy "categories_update_admin_only"
  on public.categories
  as permissive
  for update
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists "categories_delete_admin_only" on public.categories;
create policy "categories_delete_admin_only"
  on public.categories
  as permissive
  for delete
  to authenticated
  using (public.is_admin_user());

grant select on public.categories to anon, authenticated;
grant insert, update, delete on public.categories to authenticated;

-- Pastikan `assets` juga tidak menggunakan FORCE ROW LEVEL SECURITY
alter table public.assets no force row level security;

commit;
