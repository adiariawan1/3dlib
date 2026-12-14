-- =====================================================================
-- 3DLib. — Penyelarasan Enum PostgreSQL Live (`payout_status` & `seller_ledgers`)
--
-- Label Enum Live Supabase (`pg_enum`):
--   - `asset_status`       : 'draft' | 'pending_review' | 'published' | 'rejected'
--   - `ledger_entry_type`  : 'sale_income' | 'sale' | 'payout' | 'refund_deduction' | 'refund' | 'adjustment'
--   - `license_type`       : 'personal' | 'commercial'
--   - `payment_status`     : 'pending' | 'paid' | 'failed' | 'refunded'
--   - `payout_status`      : 'pending' | 'approved' | 'transferred' | 'rejected'
--   - `render_engine_type` : 'Cycles' | 'EEVEE' | 'Both'
--   - `user_role`          : 'buyer' | 'seller' | 'admin'
--
-- Perbaikan:
--   Memperbarui fungsi trigger `public.enforce_payout_security_guard()`
--   (dari migrasi 110000) agar menggunakan label enum `payout_status`
--   yang sah (`'transferred'`, bukan `'paid'`) pada pemeriksaan status
--   final dan pengisian `processed_by`/`processed_at`, sambil tetap
--   menjumlahkan seluruh mutasi `seller_ledgers.net_amount` (baik
--   `'sale_income'`, `'sale'`, `'payout'`, `'refund_deduction'`, `'refund'`,
--   maupun `'adjustment'`).
--
-- Jalankan di Supabase SQL Editor atau `supabase db push`.
-- 100% idempoten — aman dijalankan berulang kali.
-- =====================================================================

begin;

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

    -- Jumlahkan seluruh entri seller_ledgers.net_amount (sale_income, sale, payout, refund_deduction, refund, adjustment)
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

drop trigger if exists on_payout_requests_security_guard on public.payout_requests;
create trigger on_payout_requests_security_guard
  before insert or update on public.payout_requests
  for each row execute function public.enforce_payout_security_guard();

commit;
