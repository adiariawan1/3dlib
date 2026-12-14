-- =====================================================================
-- 3DLib. — OAuth Onboarding (Google & GitHub) & Aktivasi Studio Kreator
-- Mencakup:
--   1. Pembaruan `public.handle_new_user()` + trigger `on_auth_user_created`
--      agar pengguna OAuth (Google/GitHub) selalu berhasil dibuatkan profil
--      dengan username unik yang tersanitasi, full_name, avatar_url, dan
--      peran aman ('buyer' atau 'seller', tidak pernah 'admin').
--   2. Penyelarasan trigger proteksi kolom sensitif `profiles`
--      (`enforce_profile_security_guard`) agar peningkatan peran
--      `buyer -> seller` hanya diizinkan melalui pengaturan lokal transaksi
--      `app.allow_seller_upgrade = 'on'`, sementara eskalasi ke `admin`
--      dan manipulasi `is_active` tetap 100% diblokir.
--   3. RPC `SECURITY DEFINER` `public.activate_seller_studio(p_store_name)`
--      khusus pengguna `authenticated` untuk mengaktifkan Studio Kreator
--      secara sah tanpa membuat akun email kedua.
--
-- Jalankan di Supabase SQL Editor atau `supabase db push`.
-- 100% idempoten — aman dijalankan berulang kali.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. PASTIKAN HELPER `is_admin_user()` TERSEDIA
-- ---------------------------------------------------------------------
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

revoke all on function public.is_admin_user() from public, anon;
grant execute on function public.is_admin_user() to authenticated;

-- ---------------------------------------------------------------------
-- 2. TRIGGER PROFIL PENGGUNA BARU (EMAIL + GOOGLE/GITHUB OAUTH SAFE)
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_raw_username text;
  v_base_username text;
  v_candidate text;
  v_suffix text;
  v_full_name text;
  v_avatar_url text;
  v_requested_role text;
  v_role public.user_role;
  v_store_name text;
  v_attempt int;
begin
  v_raw_username := coalesce(
    nullif(trim(v_meta ->> 'username'), ''),
    nullif(trim(v_meta ->> 'user_name'), ''),
    nullif(trim(v_meta ->> 'preferred_username'), ''),
    nullif(trim(split_part(coalesce(new.email, ''), '@', 1)), ''),
    'user'
  );

  v_base_username := lower(regexp_replace(v_raw_username, '[^a-zA-Z0-9._-]+', '_', 'g'));
  v_base_username := trim(both '._-' from v_base_username);
  v_base_username := left(v_base_username, 24);

  if v_base_username is null or char_length(v_base_username) < 3 then
    v_base_username := 'user_' || substr(replace(new.id::text, '-', ''), 1, 6);
  end if;

  v_full_name := left(
    coalesce(
      nullif(trim(v_meta ->> 'full_name'), ''),
      nullif(trim(v_meta ->> 'name'), '')
    ),
    100
  );

  v_avatar_url := left(
    coalesce(
      nullif(trim(v_meta ->> 'avatar_url'), ''),
      nullif(trim(v_meta ->> 'picture'), '')
    ),
    500
  );
  if v_avatar_url is not null and v_avatar_url !~* '^https?://' then
    v_avatar_url := null;
  end if;

  -- Ketat: hanya izinkan 'buyer' atau 'seller' (tidak pernah 'admin')
  v_requested_role := lower(trim(coalesce(v_meta ->> 'role', '')));
  if v_requested_role = 'seller' then
    v_role := 'seller'::public.user_role;
  else
    v_role := 'buyer'::public.user_role;
  end if;

  v_candidate := v_base_username;

  for v_attempt in 1..10 loop
    if v_attempt > 1 or exists (
      select 1 from public.profiles p where p.username = v_candidate
    ) then
      v_suffix := substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
      v_candidate := left(v_base_username, 25) || '_' || v_suffix;
    end if;

    if v_role = 'seller' then
      v_store_name := left(
        coalesce(nullif(trim(v_meta ->> 'store_name'), ''), v_candidate),
        60
      );
    else
      v_store_name := null;
    end if;

    begin
      insert into public.profiles (
        id,
        username,
        full_name,
        role,
        avatar_url,
        store_name
      )
      values (
        new.id,
        v_candidate,
        v_full_name,
        v_role,
        v_avatar_url,
        v_store_name
      )
      on conflict (id) do nothing;

      exit;
    exception
      when unique_violation then
        v_suffix := substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
        v_candidate := left(v_base_username, 25) || '_' || v_suffix;
    end;
  end loop;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 3. PROTEKSI KOLOM SENSITIF `profiles` (IZINKAN UPGRADE SELLER VIA RPC)
--    - `buyer -> seller` hanya diizinkan saat `app.allow_seller_upgrade = 'on'`.
--    - Promosi ke `admin` & ubah `is_active` oleh non-admin tetap diblokir 100%.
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
-- 4. RPC AKTIVASI STUDIO KREATOR (`activate_seller_studio`)
--    - Memverifikasi `auth.uid()` dan panjang `p_store_name` (2–60 karakter).
--    - Mengaktifkan flag lokal transaksi `app.allow_seller_upgrade = 'on'`.
--    - Mengubah peran `buyer -> seller` serta menyimpan `store_name`;
--      jika sudah `seller` atau `admin`, hanya memperbarui `store_name`
--      tanpa mengubah peran `admin`.
-- ---------------------------------------------------------------------
create or replace function public.activate_seller_studio(
  p_store_name text
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_store_name text := trim(coalesce(p_store_name, ''));
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Anda harus masuk untuk mengaktifkan Studio Kreator.';
  end if;

  if char_length(v_clean_store_name) < 2 or char_length(v_clean_store_name) > 60 then
    raise exception 'Nama studio harus terdiri dari 2 hingga 60 karakter.';
  end if;

  select *
  into v_profile
  from public.profiles
  where id = v_uid
  for update;

  if not found then
    raise exception 'Profil pengguna tidak ditemukan.';
  end if;

  if not v_profile.is_active then
    raise exception 'Akun Anda sedang nonaktif dan tidak dapat mengaktifkan Studio Kreator.';
  end if;

  perform set_config('app.allow_seller_upgrade', 'on', true);

  update public.profiles
  set
    role = case when role = 'buyer' then 'seller'::public.user_role else role end,
    store_name = v_clean_store_name,
    updated_at = now()
  where id = v_uid
  returning * into v_profile;

  perform set_config('app.allow_seller_upgrade', 'off', true);

  return v_profile;
end;
$$;

revoke all on function public.activate_seller_studio(text) from public, anon;
grant execute on function public.activate_seller_studio(text) to authenticated;

commit;
