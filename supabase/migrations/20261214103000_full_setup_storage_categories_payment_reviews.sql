-- =====================================================================
-- 3DLib. — ALL-IN-ONE SUPABASE SETUP
-- Mencakup:
--   1. Helper RBAC (SECURITY DEFINER)
--   2. Storage Buckets (thumbnails & asset-files) + Kebijakan RLS
--   3. Seed 16 Kategori Aset 3D Standar + RLS SELECT Publik
--   4. RPC Simulasi Pembayaran (simulate_order_payment) -> memicu on_order_paid
--   5. Sistem Ulasan Pembeli Terverifikasi (asset_reviews + asset_rating_summary)
--
-- Jalankan SEKALI di Supabase SQL Editor. Skrip ini 100% idempoten.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. HELPER RBAC (SECURITY DEFINER agar aman dipanggil dari Storage RLS)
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
-- 2. STORAGE BUCKETS & KEBIJAKAN RLS (thumbnails & asset-files)
--    Path upload: <seller_id>/<file> dan <seller_id>/previews/<file>
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values
  ('thumbnails', 'thumbnails', true),
  ('asset-files', 'asset-files', false)
on conflict (id) do update
set public = excluded.public;

-- Bucket PUBLIC: thumbnails
drop policy if exists "thumbnails_select_public" on storage.objects;
create policy "thumbnails_select_public"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'thumbnails');

drop policy if exists "thumbnails_insert_seller" on storage.objects;
create policy "thumbnails_insert_seller"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'thumbnails'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and public.is_seller_or_admin()
  );

drop policy if exists "thumbnails_update_seller" on storage.objects;
create policy "thumbnails_update_seller"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'thumbnails'
    and split_part(name, '/', 1) = (select auth.uid())::text
  )
  with check (
    bucket_id = 'thumbnails'
    and split_part(name, '/', 1) = (select auth.uid())::text
  );

drop policy if exists "thumbnails_delete_seller" on storage.objects;
create policy "thumbnails_delete_seller"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'thumbnails'
    and (
      split_part(name, '/', 1) = (select auth.uid())::text
      or public.is_admin_user()
    )
  );

-- Bucket PRIVATE: asset-files
drop policy if exists "asset_files_select_authorized" on storage.objects;
create policy "asset_files_select_authorized"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'asset-files'
    and (
      split_part(name, '/', 1) = (select auth.uid())::text
      or public.is_admin_user()
      or exists (
        select 1
        from public.assets a
        join public.order_items oi on oi.asset_id = a.id
        join public.orders o on o.id = oi.order_id
        where a.file_path = storage.objects.name
          and o.buyer_id = (select auth.uid())
          and o.status = 'paid'
      )
    )
  );

drop policy if exists "asset_files_insert_seller" on storage.objects;
create policy "asset_files_insert_seller"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'asset-files'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and public.is_seller_or_admin()
  );

drop policy if exists "asset_files_update_seller" on storage.objects;
create policy "asset_files_update_seller"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'asset-files'
    and split_part(name, '/', 1) = (select auth.uid())::text
  )
  with check (
    bucket_id = 'asset-files'
    and split_part(name, '/', 1) = (select auth.uid())::text
  );

drop policy if exists "asset_files_delete_seller" on storage.objects;
create policy "asset_files_delete_seller"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'asset-files'
    and (
      split_part(name, '/', 1) = (select auth.uid())::text
      or public.is_admin_user()
    )
  );

-- ---------------------------------------------------------------------
-- 3. KATEGORI ASET 3D LENGKAP + RLS SELECT PUBLIK
-- ---------------------------------------------------------------------
alter table public.categories enable row level security;

drop policy if exists "categories_select_public" on public.categories;
create policy "categories_select_public"
  on public.categories
  for select
  to anon, authenticated
  using (true);

grant select on public.categories to anon, authenticated;

insert into public.categories (name, slug)
values
  ('Animals & Creatures', 'animals-creatures'),
  ('Buildings & Architecture', 'buildings-architecture'),
  ('Characters', 'characters'),
  ('Vehicles & Transport', 'vehicles-transport'),
  ('Nature & Plants', 'nature-plants'),
  ('Environments & Scenes', 'environments-scenes'),
  ('Furniture & Interior', 'furniture-interior'),
  ('Props & Everyday Objects', 'props-objects'),
  ('Weapons & Armor', 'weapons-armor'),
  ('Sci-Fi & Cyberpunk', 'sci-fi-cyberpunk'),
  ('Fantasy & Medieval', 'fantasy-medieval'),
  ('Electronics & Gadgets', 'electronics-gadgets'),
  ('Food & Drinks', 'food-drinks'),
  ('Materials & Shaders', 'materials-shaders'),
  ('Rigged & Animations', 'rigged-animations'),
  ('3D Printable & Sculpt', '3d-printable-sculpt')
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------
-- 4. RPC SIMULASI PEMBAYARAN (simulate_order_payment)
--    Mengubah orders.status dari 'pending' menjadi 'paid', mengisi paid_at
--    & payment_gateway_ref, sehingga trigger on_order_paid otomatis mencatat
--    pendapatan bersih penjual (potongan 10%) ke seller_ledgers.
-- ---------------------------------------------------------------------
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

  update public.orders
  set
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

-- ---------------------------------------------------------------------
-- 5. SISTEM ULASAN PEMBELI TERVERIFIKASI (asset_reviews)
-- ---------------------------------------------------------------------
create table if not exists public.asset_reviews (
  id             uuid primary key default gen_random_uuid(),
  asset_id       uuid not null,
  buyer_id       uuid not null,
  order_item_id  uuid not null,
  rating         smallint not null,
  title          text,
  comment        text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  constraint asset_reviews_asset_id_fkey
    foreign key (asset_id) references public.assets (id) on delete cascade,
  constraint asset_reviews_buyer_id_fkey
    foreign key (buyer_id) references public.profiles (id) on delete cascade,
  constraint asset_reviews_order_item_id_fkey
    foreign key (order_item_id) references public.order_items (id) on delete cascade,

  constraint asset_reviews_order_item_id_key unique (order_item_id),
  constraint asset_reviews_asset_buyer_key unique (asset_id, buyer_id),

  constraint asset_reviews_rating_check check (rating between 1 and 5),
  constraint asset_reviews_title_length check (title is null or char_length(title) <= 120),
  constraint asset_reviews_comment_length check (comment is null or char_length(comment) <= 2000)
);

create index if not exists asset_reviews_asset_id_idx on public.asset_reviews (asset_id);
create index if not exists asset_reviews_buyer_id_idx on public.asset_reviews (buyer_id);

create or replace function public.is_verified_purchase(
  p_order_item_id uuid,
  p_asset_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where oi.id = p_order_item_id
      and oi.asset_id = p_asset_id
      and o.buyer_id = auth.uid()
      and o.status = 'paid'
  );
$$;

revoke all on function public.is_verified_purchase(uuid, uuid) from public, anon;
grant execute on function public.is_verified_purchase(uuid, uuid) to authenticated;

create or replace function public.handle_asset_review_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.asset_id      := old.asset_id;
  new.buyer_id      := old.buyer_id;
  new.order_item_id := old.order_item_id;
  new.created_at    := old.created_at;
  new.updated_at    := now();
  return new;
end;
$$;

drop trigger if exists on_asset_review_update on public.asset_reviews;
create trigger on_asset_review_update
  before update on public.asset_reviews
  for each row execute function public.handle_asset_review_update();

alter table public.asset_reviews enable row level security;

drop policy if exists "asset_reviews_select_public" on public.asset_reviews;
create policy "asset_reviews_select_public"
  on public.asset_reviews
  for select
  to anon, authenticated
  using (true);

drop policy if exists "asset_reviews_insert_verified_buyer" on public.asset_reviews;
create policy "asset_reviews_insert_verified_buyer"
  on public.asset_reviews
  for insert
  to authenticated
  with check (
    buyer_id = (select auth.uid())
    and public.is_verified_purchase(order_item_id, asset_id)
  );

drop policy if exists "asset_reviews_update_own" on public.asset_reviews;
create policy "asset_reviews_update_own"
  on public.asset_reviews
  for update
  to authenticated
  using (buyer_id = (select auth.uid()))
  with check (
    buyer_id = (select auth.uid())
    and public.is_verified_purchase(order_item_id, asset_id)
  );

drop policy if exists "asset_reviews_delete_own_or_admin" on public.asset_reviews;
create policy "asset_reviews_delete_own_or_admin"
  on public.asset_reviews
  for delete
  to authenticated
  using (
    buyer_id = (select auth.uid())
    or public.is_admin_user()
  );

grant select on public.asset_reviews to anon, authenticated;
grant insert, update, delete on public.asset_reviews to authenticated;

create or replace view public.asset_rating_summary
with (security_invoker = true)
as
select
  r.asset_id,
  count(*)::int                            as review_count,
  round(avg(r.rating)::numeric, 2)::float8 as average_rating
from public.asset_reviews r
group by r.asset_id;

grant select on public.asset_rating_summary to anon, authenticated;

commit;
