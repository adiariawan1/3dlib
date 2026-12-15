-- =====================================================================
-- 3DLib. — Fix Pemrosesan Pencairan Dana Kreator oleh Admin
--          (`payout_requests` & `seller_ledgers`)
--
-- Akar Masalah:
--   1. Trigger lama pada `public.payout_requests` (seperti `on_payout_paid`
--      atau versi awal `on_payout_requests_security_guard`) masih merujuk
--      literal `'paid'` pada enum `payout_status` yang nilai sahnya adalah
--      `('pending', 'approved', 'transferred', 'rejected')`, sehingga
--      setiap UPDATE oleh admin memicu error 22P02.
--   2. Kebijakan RLS/GRANT pada `payout_requests` atau `seller_ledgers`
--      harus selaras agar transisi `pending -> approved`, `pending ->
--      transferred`, `approved -> transferred`, dan `-> rejected` berjalan
--      lancar dan otomatis mencatat potongan saldo `-amount` ke
--      `seller_ledgers` tanpa potongan ganda.
--
-- Jalankan di Supabase SQL Editor atau `supabase db push`.
-- 100% idempoten — aman dijalankan berulang kali.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. PASTIKAN HELPER RBAC TERBARU & AMAN UNTUK `anon`/`authenticated`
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
-- 2. BERSIHKAN SEMUA TRIGGER LAMA YANG MERUJUK `'paid'` ATAU MENULIS
--    KE `seller_ledgers` PADA `public.payout_requests`
-- ---------------------------------------------------------------------
do $$
declare
  v_trig record;
  v_trig_def text;
  v_func_def text;
begin
  for v_trig in
    select
      t.tgname,
      t.oid as tg_oid,
      t.tgfoid as fn_oid,
      l.lanname as fn_lang
    from pg_trigger t
    join pg_proc p on p.oid = t.tgfoid
    join pg_language l on l.oid = p.prolang
    where t.tgrelid = 'public.payout_requests'::regclass
      and not t.tgisinternal
  loop
    v_trig_def := coalesce(pg_get_triggerdef(v_trig.tg_oid), '');
    v_func_def := case
      when v_trig.fn_lang in ('plpgsql', 'sql')
        then coalesce(pg_get_functiondef(v_trig.fn_oid), '')
      else ''
    end;

    if v_trig_def ~* '''paid'''
      or v_func_def ~* '''paid'''
      or v_func_def ~* 'seller_ledgers'
      or v_trig.tgname in (
        'on_payout_paid',
        'on_payout_transferred',
        'on_payout_requests_security_guard'
      )
    then
      execute format('drop trigger if exists %I on public.payout_requests', v_trig.tgname);
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. TRIGGER KANONIKAL `enforce_payout_security_guard()`
--    Hanya menggunakan nilai enum sah: 'pending', 'approved', 'transferred', 'rejected'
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
  v_min_payout numeric(14,2);
  v_ledger_balance numeric(14,2);
  v_pending_payouts numeric(14,2);
  v_available numeric(14,2);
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
        raise exception 'Identitas kreator tidak cocok dengan sesi aktif.';
      end if;
      if not public.is_seller_or_admin() then
        raise exception 'Hanya kreator yang dapat mengajukan pencairan.';
      end if;
      if new.status <> 'pending' then
        raise exception 'Pengajuan pencairan baru harus berstatus menunggu.';
      end if;
      new.processed_by := null;
      new.processed_at := null;
      new.admin_note := null;

      if to_regclass('public.platform_settings') is not null then
        execute 'select coalesce(min_payout_amount, 0)::numeric(14,2) from public.platform_settings where id = 1'
          into v_min_payout;
        if v_min_payout is not null and new.amount < v_min_payout then
          raise exception 'Nominal pencairan kurang dari batas minimal penarikan.';
        end if;
      end if;
    end if;

    select coalesce(sum(sl.net_amount), 0)::numeric(14,2)
    into v_ledger_balance
    from public.seller_ledgers sl
    where sl.seller_id = new.seller_id;

    select coalesce(sum(pr.amount), 0)::numeric(14,2)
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
    if old.status in ('transferred', 'rejected') then
      raise exception 'Pengajuan pencairan yang sudah ditransfer atau ditolak tidak dapat diubah kembali.';
    end if;
    if new.seller_id is distinct from old.seller_id or new.amount is distinct from old.amount then
      raise exception 'Kreator dan nominal pencairan tidak dapat diubah saat pemrosesan.';
    end if;
    if new.status in ('approved', 'transferred', 'rejected') and auth.uid() is not null then
      new.processed_by := coalesce(new.processed_by, auth.uid());
      new.processed_at := coalesce(new.processed_at, now());
    end if;
    return new;
  end if;

  return new;
end;
$$;

create trigger on_payout_requests_security_guard
  before insert or update on public.payout_requests
  for each row execute function public.enforce_payout_security_guard();

-- ---------------------------------------------------------------------
-- 4. TRIGGER KANONIKAL `handle_payout_transferred()` (SECURITY DEFINER)
--    Mencatat potongan saldo `-amount` ke `seller_ledgers` sekali saja
--    saat `payout_requests.status` berubah menjadi `'transferred'`.
-- ---------------------------------------------------------------------
create or replace function public.handle_payout_transferred()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_abs_amount numeric(14,2) := round(abs(coalesce(new.amount, 0))::numeric, 2);
begin
  if v_abs_amount <= 0 then
    return new;
  end if;

  if not exists (
    select 1
    from public.seller_ledgers sl
    where sl.payout_id = new.id
      and sl.entry_type = 'payout'
  ) then
    insert into public.seller_ledgers (
      seller_id,
      payout_id,
      entry_type,
      gross_amount,
      platform_fee,
      net_amount,
      description
    )
    values (
      new.seller_id,
      new.id,
      'payout'::public.ledger_entry_type,
      v_abs_amount,
      0,
      -v_abs_amount,
      'Pencairan dana ke ' || coalesce(nullif(trim(new.bank_name), ''), 'rekening') ||
        ' (' || coalesce(nullif(trim(new.account_number), ''), '-') || ')'
    );
  end if;

  return new;
end;
$$;

create trigger on_payout_transferred
  after update on public.payout_requests
  for each row
  when (new.status = 'transferred' and old.status is distinct from 'transferred')
  execute function public.handle_payout_transferred();

-- ---------------------------------------------------------------------
-- 5. RLS & GRANT SELARAS PADA `payout_requests` & `seller_ledgers`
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
-- 6. BACKFILL IDEMPOTEN UNTUK PENCAIRAN `'transferred'` YANG BELUM
--    TERCATAT POTONGANNYA DI `seller_ledgers`
-- ---------------------------------------------------------------------
insert into public.seller_ledgers (
  seller_id,
  payout_id,
  entry_type,
  gross_amount,
  platform_fee,
  net_amount,
  description,
  created_at
)
select
  pr.seller_id,
  pr.id,
  'payout'::public.ledger_entry_type,
  round(abs(pr.amount)::numeric, 2),
  0,
  -round(abs(pr.amount)::numeric, 2),
  'Pencairan dana ke ' || coalesce(nullif(trim(pr.bank_name), ''), 'rekening') ||
    ' (' || coalesce(nullif(trim(pr.account_number), ''), '-') || ')',
  coalesce(pr.processed_at, pr.created_at, now())
from public.payout_requests pr
where pr.status = 'transferred'
  and coalesce(pr.amount, 0) > 0
  and not exists (
    select 1
    from public.seller_ledgers sl
    where sl.payout_id = pr.id
      and sl.entry_type = 'payout'
  );

commit;
