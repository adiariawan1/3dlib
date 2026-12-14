-- =====================================================================
-- 3DLib. — Storage Buckets & Kebijakan RLS (thumbnails & asset-files)
-- Jalankan di Supabase SQL Editor. Skrip ini idempoten (aman diulang).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. PASTIKAN BUCKET TERSEDIA
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values
  ('thumbnails', 'thumbnails', true),
  ('asset-files', 'asset-files', false)
on conflict (id) do update
set public = excluded.public;

-- ---------------------------------------------------------------------
-- 2. BUCKET PUBLIC: thumbnails
--    Path upload: <seller_id>/<file> dan <seller_id>/previews/<file>
-- ---------------------------------------------------------------------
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
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.role in ('seller', 'admin')
    )
  );

drop policy if exists "thumbnails_update_seller" on storage.objects;
create policy "thumbnails_update_seller"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'thumbnails'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'thumbnails'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "thumbnails_delete_seller" on storage.objects;
create policy "thumbnails_delete_seller"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'thumbnails'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.role = 'admin'
      )
    )
  );

-- ---------------------------------------------------------------------
-- 3. BUCKET PRIVATE: asset-files
--    Path upload: <seller_id>/<file>
--    Unduh (SELECT): penjual pemilik, admin, atau pembeli dengan order paid
-- ---------------------------------------------------------------------
drop policy if exists "asset_files_select_authorized" on storage.objects;
create policy "asset_files_select_authorized"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'asset-files'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.role = 'admin'
      )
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
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.role in ('seller', 'admin')
    )
  );

drop policy if exists "asset_files_update_seller" on storage.objects;
create policy "asset_files_update_seller"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'asset-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'asset-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "asset_files_delete_seller" on storage.objects;
create policy "asset_files_delete_seller"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'asset-files'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.role = 'admin'
      )
    )
  );

commit;
