import { supabase } from '../supabase/client';
import type { Database, ProfileRow, UserRole } from '../../types/database.types';

export type OAuthProvider = 'google' | 'github';

export interface OAuthRoleIntent {
  role: 'buyer' | 'seller';
  storeName?: string;
}

export interface FormattedAuthError {
  message: string;
  isRateLimited: boolean;
  providerDisabled: boolean;
}

export interface RegisterInput {
  email: string;
  password: string;
  username: string;
  fullName?: string;
  role: Extract<UserRole, 'buyer' | 'seller'>;
  storeName?: string;
}

export interface UpdateProfileInput {
  full_name?: string | null;
  store_name?: string | null;
  bio?: string | null;
  avatar_url?: string | null;
}

type ProfileUpdatePayload = Database['public']['Tables']['profiles']['Update'];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,32}$/;
const OAUTH_INTENT_STORAGE_KEY = '3dlib_oauth_intent';
const OAUTH_SETTINGS_CACHE_TTL_MS = 60_000;
const MIN_STORE_NAME_LENGTH = 2;
const MAX_STORE_NAME_LENGTH = 60;

interface AuthSettingsResponse {
  external?: {
    google?: boolean;
    github?: boolean;
  };
}

let cachedEnabledProviders: { providers: OAuthProvider[]; expiresAt: number } | null = null;
let inflightProvidersRequest: Promise<OAuthProvider[]> | null = null;

function normalizeOptionalString(
  value: string | null | undefined,
  maxLength: number
): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed.slice(0, maxLength);
}

function clearStoredOAuthIntent(): void {
  try {
    sessionStorage.removeItem(OAUTH_INTENT_STORAGE_KEY);
  } catch {
    // Abaikan jika sessionStorage tidak tersedia pada lingkungan peramban
  }
}

export async function fetchEnabledOAuthProviders(): Promise<OAuthProvider[]> {
  if (cachedEnabledProviders && Date.now() < cachedEnabledProviders.expiresAt) {
    return [...cachedEnabledProviders.providers];
  }

  if (inflightProvidersRequest) {
    return inflightProvidersRequest;
  }

  const baseUrl = String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '');
  const anonKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '');
  if (!baseUrl || !anonKey) {
    return [];
  }

  const request = fetch(`${baseUrl}/auth/v1/settings`, {
    method: 'GET',
    headers: { apikey: anonKey },
  })
    .then(async (response): Promise<OAuthProvider[]> => {
      if (!response.ok) return [];
      const data = (await response.json()) as AuthSettingsResponse;
      const providers: OAuthProvider[] = [];
      if (data.external?.google === true) providers.push('google');
      if (data.external?.github === true) providers.push('github');

      cachedEnabledProviders = {
        providers,
        expiresAt: Date.now() + OAUTH_SETTINGS_CACHE_TTL_MS,
      };
      return [...providers];
    })
    .catch((): OAuthProvider[] => [])
    .finally(() => {
      if (inflightProvidersRequest === request) {
        inflightProvidersRequest = null;
      }
    });

  inflightProvidersRequest = request;
  return request;
}

export async function loginWithOAuth(
  provider: OAuthProvider,
  intent?: OAuthRoleIntent
): Promise<void> {
  if (provider !== 'google' && provider !== 'github') {
    throw new Error('Penyedia login sosial tidak didukung.');
  }

  const enabledProviders = await fetchEnabledOAuthProviders();
  if (!enabledProviders.includes(provider)) {
    clearStoredOAuthIntent();
    throw new Error('Login dengan penyedia ini belum diaktifkan.');
  }

  if (intent?.role === 'seller') {
    const cleanStoreName = normalizeOptionalString(intent.storeName, MAX_STORE_NAME_LENGTH);
    const payload: OAuthRoleIntent = cleanStoreName
      ? { role: 'seller', storeName: cleanStoreName }
      : { role: 'seller' };
    try {
      sessionStorage.setItem(OAUTH_INTENT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Tetap lanjutkan proses OAuth meski sessionStorage terbatas
    }
  } else {
    clearStoredOAuthIntent();
  }

  const redirectTo = `${window.location.origin}/`;
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo },
  });

  if (error) {
    clearStoredOAuthIntent();
    throw error;
  }
}

export function consumeOAuthRoleIntent(): OAuthRoleIntent | null {
  let raw: string | null;
  try {
    raw = sessionStorage.getItem(OAUTH_INTENT_STORAGE_KEY);
    sessionStorage.removeItem(OAUTH_INTENT_STORAGE_KEY);
  } catch {
    return null;
  }

  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;

    const record = parsed as Record<string, unknown>;
    if (record.role !== 'buyer' && record.role !== 'seller') return null;

    const storeName =
      typeof record.storeName === 'string'
        ? normalizeOptionalString(record.storeName, MAX_STORE_NAME_LENGTH) ?? undefined
        : undefined;

    return storeName ? { role: record.role, storeName } : { role: record.role };
  } catch {
    return null;
  }
}

export async function activateSellerStudio(storeName: string): Promise<ProfileRow> {
  const cleanName = storeName.trim();
  if (cleanName.length < MIN_STORE_NAME_LENGTH || cleanName.length > MAX_STORE_NAME_LENGTH) {
    throw new Error(
      `Nama studio harus terdiri dari ${MIN_STORE_NAME_LENGTH} hingga ${MAX_STORE_NAME_LENGTH} karakter.`
    );
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error('Sesi autentikasi tidak valid. Silakan masuk kembali.');
  }

  const { data, error } = await supabase.rpc('activate_seller_studio', {
    p_store_name: cleanName,
  });

  if (error) {
    if (
      error.code === 'PGRST202' ||
      error.message.toLowerCase().includes('activate_seller_studio')
    ) {
      throw new Error('Layanan aktivasi Studio Kreator sedang tidak tersedia saat ini.');
    }
    throw new Error('Gagal mengaktifkan Studio Kreator. Silakan coba lagi.');
  }

  return data;
}

export function formatAuthError(err: unknown): FormattedAuthError {
  let rawMessage = '';
  let status: number | undefined;
  let code = '';

  if (typeof err === 'string') {
    rawMessage = err;
  } else if (err && typeof err === 'object') {
    const record = err as Record<string, unknown>;
    if (typeof record.message === 'string') rawMessage = record.message;
    if (typeof record.status === 'number') status = record.status;
    if (typeof record.code === 'string') code = record.code;
  }

  const lowerMessage = rawMessage.toLowerCase();
  const lowerCode = code.toLowerCase();

  const isRateLimited =
    status === 429 ||
    lowerCode === 'over_email_send_rate_limit' ||
    lowerCode === 'over_request_rate_limit' ||
    /rate\s*limit|too\s*many\s*requests|over_email_send_rate_limit|only request this after/i.test(
      rawMessage
    );

  if (isRateLimited) {
    return {
      message:
        'Terlalu banyak permintaan email dalam waktu singkat. Silakan tunggu beberapa saat sebelum mencoba lagi.',
      isRateLimited: true,
      providerDisabled: false,
    };
  }

  const providerDisabled =
    /provider is not enabled|unsupported provider|oauth.*disabled|provider.*disabled|penyedia ini belum diaktifkan/i.test(
      rawMessage
    ) || lowerCode === 'provider_disabled';

  if (providerDisabled) {
    return {
      message: 'Login dengan penyedia ini belum diaktifkan.',
      isRateLimited: false,
      providerDisabled: true,
    };
  }

  if (
    lowerCode === 'user_banned' ||
    /user is banned|banned|telah dinonaktifkan oleh pengelola/i.test(rawMessage)
  ) {
    return {
      message: 'Akun Anda telah dinonaktifkan oleh pengelola.',
      isRateLimited: false,
      providerDisabled: false,
    };
  }

  if (
    lowerCode === 'email_not_confirmed' ||
    lowerMessage.includes('email not confirmed')
  ) {
    return {
      message:
        'Alamat email Anda belum dikonfirmasi. Periksa kotak masuk atau folder spam Anda.',
      isRateLimited: false,
      providerDisabled: false,
    };
  }

  if (
    lowerCode === 'invalid_credentials' ||
    lowerMessage.includes('invalid login credentials') ||
    lowerMessage.includes('invalid email or password')
  ) {
    return {
      message: 'Email atau kata sandi tidak sesuai. Silakan periksa kembali.',
      isRateLimited: false,
      providerDisabled: false,
    };
  }

  if (
    lowerMessage.includes('user already registered') ||
    lowerMessage.includes('already been registered')
  ) {
    return {
      message: 'Email ini sudah terdaftar. Silakan masuk dengan akun Anda.',
      isRateLimited: false,
      providerDisabled: false,
    };
  }

  return {
    message: rawMessage.trim() || 'Gagal memproses autentikasi. Silakan coba lagi.',
    isRateLimited: false,
    providerDisabled: false,
  };
}

export async function registerUser(input: RegisterInput) {
  const email = input.email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    throw new Error('Format alamat email tidak valid.');
  }

  if (input.password.length < 6 || input.password.length > 128) {
    throw new Error('Kata sandi harus terdiri dari 6 hingga 128 karakter.');
  }

  const username = input.username.trim();
  if (!USERNAME_PATTERN.test(username)) {
    throw new Error(
      'Username harus terdiri dari 3-32 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).'
    );
  }

  // Tolak percobaan eskalasi peran (mis. pendaftaran mandiri menjadi admin)
  if (input.role !== 'buyer' && input.role !== 'seller') {
    throw new Error('Peran pendaftaran hanya diperbolehkan untuk Pembeli atau Kreator.');
  }

  const cleanFullName = normalizeOptionalString(input.fullName, 100);
  const cleanStoreName =
    input.role === 'seller'
      ? (normalizeOptionalString(input.storeName, MAX_STORE_NAME_LENGTH) ?? username)
      : null;

  const { data, error } = await supabase.auth.signUp({
    email,
    password: input.password,
    options: {
      data: {
        username,
        full_name: cleanFullName,
        role: input.role,
        store_name: cleanStoreName,
      },
    },
  });

  if (error) throw error;
  return data;
}

export async function loginUser(email: string, password: string) {
  const cleanEmail = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(cleanEmail)) {
    throw new Error('Masukkan alamat email yang valid.');
  }
  if (!password) {
    throw new Error('Kata sandi wajib diisi.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (error) throw error;

  if (data.user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('is_active')
      .eq('id', data.user.id)
      .maybeSingle();

    if (profile && profile.is_active === false) {
      await supabase.auth.signOut();
      throw new Error('Akun Anda telah dinonaktifkan oleh pengelola.');
    }
  }

  return data;
}

export async function logoutUser(): Promise<void> {
  clearStoredOAuthIntent();
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function getCurrentProfile(): Promise<ProfileRow | null> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return null;

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (profileError) throw profileError;
  return profile;
}

export async function updateCurrentProfile(
  userId: string,
  updates: UpdateProfileInput
): Promise<ProfileRow> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error('Sesi autentikasi tidak valid. Silakan masuk kembali.');
  }

  if (userId.trim() !== user.id) {
    throw new Error('Anda tidak memiliki izin mengubah profil milik akun lain.');
  }

  // Whitelist ketat: cegah eskalasi role / is_active via payload tak terduga
  const sanitizedUpdates: ProfileUpdatePayload = {
    updated_at: new Date().toISOString(),
  };

  if (updates.full_name !== undefined) {
    sanitizedUpdates.full_name = normalizeOptionalString(updates.full_name, 100);
  }
  if (updates.store_name !== undefined) {
    sanitizedUpdates.store_name = normalizeOptionalString(updates.store_name, 80);
  }
  if (updates.bio !== undefined) {
    sanitizedUpdates.bio = normalizeOptionalString(updates.bio, 1000);
  }
  if (updates.avatar_url !== undefined) {
    const cleanUrl = normalizeOptionalString(updates.avatar_url, 500);
    if (cleanUrl !== null && !/^https?:\/\//i.test(cleanUrl)) {
      throw new Error('URL avatar harus menggunakan protokol http:// atau https://.');
    }
    sanitizedUpdates.avatar_url = cleanUrl;
  }

  const { data, error } = await supabase
    .from('profiles')
    .update(sanitizedUpdates)
    .eq('id', user.id)
    .select()
    .single();

  if (error) {
    throw new Error('Gagal memperbarui profil. Silakan coba lagi.');
  }
  return data;
}
