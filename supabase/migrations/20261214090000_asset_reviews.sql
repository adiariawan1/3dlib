-- =====================================================================
-- 3DLib. — Sistem Ulasan Pembeli Terverifikasi (asset_reviews)
-- Jalankan di Supabase SQL Editor (atau `supabase db push`).
-- Skrip ini idempoten: aman dijalankan ulang.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. TABEL asset_reviews
--    Satu ulasan per (asset, buyer) dan per order_item.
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

-- ---------------------------------------------------------------------
-- 2. FUNGSI VERIFIKASI PEMBELIAN
--    TRUE jika order_item milik auth.uid(), merujuk asset yang sama,
--    dan pesanan induknya berstatus 'paid'. SECURITY DEFINER agar tidak
--    bergantung pada kebijakan RLS orders/order_items.
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- 3. TRIGGER: kunci kolom relasi & perbarui updated_at saat UPDATE
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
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
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'admin'
    )
  );

grant select on public.asset_reviews to anon, authenticated;
grant insert, update, delete on public.asset_reviews to authenticated;

-- ---------------------------------------------------------------------
-- 5. VIEW RINGKASAN RATING (security_invoker => patuh RLS pemanggil)
-- ---------------------------------------------------------------------
create or replace view public.asset_rating_summary
with (security_invoker = true)
as
select
  r.asset_id,
  count(*)::int                              as review_count,
  round(avg(r.rating)::numeric, 2)::float8   as average_rating
from public.asset_reviews r
group by r.asset_id;

grant select on public.asset_rating_summary to anon, authenticated;

commit;
