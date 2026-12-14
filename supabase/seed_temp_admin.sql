-- =====================================================================
-- 3DLib. — SEED AKUN ADMIN VERIFIKATOR SEMENTARA (KHUSUS DEVELOPMENT)
-- Jalankan di Supabase SQL Editor. Aman dijalankan ulang (idempoten).
-- PENTING: Ganti kata sandi atau hapus akun ini sebelum produksi!
-- =====================================================================

do $$
declare
  v_email    text := 'admin@3dlib.local';
  v_password text := 'Admin3DLib#2026';
  v_username text := 'admin_verifikator';
  v_user_id  uuid;
begin
  select id into v_user_id
  from auth.users
  where email = v_email
  limit 1;

  if v_user_id is null then
    v_user_id := gen_random_uuid();

    insert into auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token,
      email_change,
      email_change_token_new,
      recovery_token
    )
    values (
      '00000000-0000-0000-0000-000000000000',
      v_user_id,
      'authenticated',
      'authenticated',
      v_email,
      extensions.crypt(v_password, extensions.gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('username', v_username, 'full_name', 'Admin Verifikator'),
      now(),
      now(),
      '',
      '',
      '',
      ''
    );

    insert into auth.identities (
      id,
      user_id,
      identity_data,
      provider,
      provider_id,
      last_sign_in_at,
      created_at,
      updated_at
    )
    values (
      gen_random_uuid(),
      v_user_id,
      jsonb_build_object(
        'sub', v_user_id::text,
        'email', v_email,
        'email_verified', true,
        'phone_verified', false
      ),
      'email',
      v_user_id::text,
      now(),
      now(),
      now()
    );
  else
    update auth.users
    set
      encrypted_password = extensions.crypt(v_password, extensions.gen_salt('bf')),
      email_confirmed_at = coalesce(email_confirmed_at, now()),
      updated_at = now()
    where id = v_user_id;
  end if;

  insert into public.profiles (id, username, full_name, role, store_name, is_active)
  values (v_user_id, v_username, 'Admin Verifikator', 'admin', 'Tim Moderasi 3DLib', true)
  on conflict (id) do update
  set
    role = 'admin',
    full_name = 'Admin Verifikator',
    is_active = true,
    updated_at = now();
end $$;
