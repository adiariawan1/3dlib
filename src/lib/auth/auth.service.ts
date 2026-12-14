import { supabase } from '../supabase/client';
import type { ProfileRow, UserRole } from '../../types/database.types';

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

export async function registerUser(input: RegisterInput) {
  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: {
        username: input.username,
        full_name: input.fullName ?? null,
        role: input.role,
        store_name: input.role === 'seller' ? (input.storeName ?? input.username) : null,
      },
    },
  });

  if (error) throw error;
  return data;
}

export async function loginUser(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) throw error;
  return data;
}

export async function logoutUser(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function getCurrentProfile(): Promise<ProfileRow | null> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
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
  const { data, error } = await supabase
    .from('profiles')
    .update({
      ...updates,
      updated_at: new Date().toISOString(),
    })
    .eq('id', userId)
    .select()
    .single();

  if (error) throw error;
  return data;
}