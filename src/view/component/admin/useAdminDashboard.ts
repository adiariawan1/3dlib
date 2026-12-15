import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  computeAdminTreasurySummary,
  fetchAdminTreasuryEntries,
  fetchAllPayoutRequests,
  fetchAllUsers,
  fetchPendingAssets,
  fetchPlatformSettings,
  type AdminTreasurySummary,
} from '../../../lib/api/admin.api';
import {
  fetchApprovedAssets,
  fetchCategories,
} from '../../../lib/api/assets.api';
import { getErrorMessage } from '../../../lib/format';
import { supabase } from '../../../lib/supabase/client';
import type {
  CategoryRow,
  PlatformSettingsRow,
  ProfileRow,
} from '../../../types/database.types';

async function fetchRecentlyReviewedAssets() {
  const { data, error } = await supabase
    .from('assets')
    .select(`
      id, title, price, status, rejection_reason, updated_at, thumbnail_url,
      blender_version, render_engine,
      categories ( id, name, slug ),
      profiles!assets_seller_id_fkey ( id, username, store_name )
    `)
    .in('status', ['published', 'rejected'])
    .order('updated_at', { ascending: false })
    .limit(12);

  if (error || !data) return [];
  return data;
}

export type AdminPendingAsset = Awaited<ReturnType<typeof fetchPendingAssets>>[number];
export type AdminPublishedAsset = Awaited<ReturnType<typeof fetchApprovedAssets>>[number];
export type AdminPayoutRequest = Awaited<ReturnType<typeof fetchAllPayoutRequests>>[number];
export type AdminReviewedAsset = Awaited<ReturnType<typeof fetchRecentlyReviewedAssets>>[number];
export type AdminTreasuryEntry = Awaited<ReturnType<typeof fetchAdminTreasuryEntries>>[number];

export interface AdminDashboardData {
  pendingAssets: AdminPendingAsset[];
  publishedAssets: AdminPublishedAsset[];
  recentlyReviewedAssets: AdminReviewedAsset[];
  payoutRequests: AdminPayoutRequest[];
  categories: CategoryRow[];
  treasuryEntries: AdminTreasuryEntry[];
  treasuryError: string | null;
  platformSettings: PlatformSettingsRow | null;
  settingsError: string | null;
  users: ProfileRow[];
  usersError: string | null;
}

export interface AdminDashboardState {
  data: AdminDashboardData | null;
  treasuryEntries: AdminTreasuryEntry[];
  treasurySummary: AdminTreasurySummary;
  treasuryError: string | null;
  platformSettings: PlatformSettingsRow | null;
  settingsError: string | null;
  users: ProfileRow[];
  usersError: string | null;
  loading: boolean;
  error: string | null;
  realtimeConnected: boolean;
  lastRealtimeSyncAt: string | null;
  lastRealtimeTable: string | null;
  refresh: () => void;
}

interface InternalState {
  key: string;
  data: AdminDashboardData | null;
  error: string | null;
}

async function loadTreasurySafe(): Promise<{
  entries: AdminTreasuryEntry[];
  error: string | null;
}> {
  try {
    const entries = await fetchAdminTreasuryEntries();
    return { entries: entries ?? [], error: null };
  } catch (err) {
    return {
      entries: [],
      error: getErrorMessage(err, 'Data kas admin belum dapat dimuat saat ini.'),
    };
  }
}

async function loadPlatformSettingsSafe(): Promise<{
  settings: PlatformSettingsRow | null;
  error: string | null;
}> {
  try {
    const settings = await fetchPlatformSettings();
    return { settings, error: null };
  } catch (err) {
    return {
      settings: null,
      error: getErrorMessage(err, 'Pengaturan potongan dan regulasi belum dapat dimuat.'),
    };
  }
}

async function loadUsersSafe(): Promise<{
  users: ProfileRow[];
  error: string | null;
}> {
  try {
    const users = await fetchAllUsers();
    return { users: users ?? [], error: null };
  } catch (err) {
    return {
      users: [],
      error: getErrorMessage(err, 'Daftar pengguna belum dapat dimuat saat ini.'),
    };
  }
}

async function loadAdminDashboard(): Promise<AdminDashboardData> {
  const [
    pendingAssets,
    publishedAssets,
    payoutRequests,
    categories,
    recentlyReviewedAssets,
    treasuryResult,
    settingsResult,
    usersResult,
  ] = await Promise.all([
    fetchPendingAssets(),
    fetchApprovedAssets(),
    fetchAllPayoutRequests(),
    fetchCategories(),
    fetchRecentlyReviewedAssets(),
    loadTreasurySafe(),
    loadPlatformSettingsSafe(),
    loadUsersSafe(),
  ]);

  return {
    pendingAssets: pendingAssets ?? [],
    publishedAssets: publishedAssets ?? [],
    recentlyReviewedAssets,
    payoutRequests: payoutRequests ?? [],
    categories: categories ?? [],
    treasuryEntries: treasuryResult.entries,
    treasuryError: treasuryResult.error,
    platformSettings: settingsResult.settings,
    settingsError: settingsResult.error,
    users: usersResult.users,
    usersError: usersResult.error,
  };
}

const REALTIME_TABLE_LABELS: Record<string, string> = {
  assets: 'Aset 3D',
  payout_requests: 'Pencairan Kreator',
  categories: 'Kategori',
  platform_treasury: 'Kas Admin',
  platform_settings: 'Potongan & Regulasi',
  profiles: 'Pengguna',
};

export function useAdminDashboard(adminId: string | null): AdminDashboardState {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<InternalState>({
    key: '',
    data: null,
    error: null,
  });
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [lastRealtimeSyncAt, setLastRealtimeSyncAt] = useState<string | null>(null);
  const [lastRealtimeTable, setLastRealtimeTable] = useState<string | null>(null);

  const requestKey = adminId ? `${adminId}|${version}` : '';

  useEffect(() => {
    if (!adminId) return;
    let cancelled = false;

    loadAdminDashboard()
      .then((data) => {
        if (!cancelled) {
          setState({ key: requestKey, data, error: null });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState((prev) => ({
            key: requestKey,
            data: prev.key.startsWith(`${adminId}|`) ? prev.data : null,
            error: getErrorMessage(err, 'Gagal memuat data dasbor admin.'),
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [adminId, requestKey]);

  useEffect(() => {
    if (!adminId) return;
    let cancelled = false;
    let debounceTimer: number | null = null;

    const scheduleRefresh = (table: string) => {
      if (cancelled) return;
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        if (cancelled) return;
        setLastRealtimeSyncAt(new Date().toISOString());
        setLastRealtimeTable(REALTIME_TABLE_LABELS[table] ?? table);
        setVersion((current) => current + 1);
      }, 250);
    };

    const channel = supabase
      .channel(`admin-control-center-live-${adminId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'assets' },
        () => scheduleRefresh('assets')
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'payout_requests' },
        () => scheduleRefresh('payout_requests')
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'categories' },
        () => scheduleRefresh('categories')
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'platform_treasury' },
        () => scheduleRefresh('platform_treasury')
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'platform_settings' },
        () => scheduleRefresh('platform_settings')
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles' },
        () => scheduleRefresh('profiles')
      )
      .subscribe((status) => {
        if (!cancelled) {
          setRealtimeConnected(status === 'SUBSCRIBED');
        }
      });

    return () => {
      cancelled = true;
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      void supabase.removeChannel(channel);
    };
  }, [adminId]);

  const belongsToAdmin = adminId !== null && state.key.startsWith(`${adminId}|`);
  const data = belongsToAdmin ? state.data : null;
  const treasuryEntries = useMemo(() => data?.treasuryEntries ?? [], [data]);
  const treasurySummary = useMemo(
    () => computeAdminTreasurySummary(treasuryEntries),
    [treasuryEntries]
  );
  const users = useMemo(() => data?.users ?? [], [data]);

  const refresh = useCallback(() => {
    setVersion((current) => current + 1);
  }, []);

  return {
    data,
    treasuryEntries,
    treasurySummary,
    treasuryError: data?.treasuryError ?? null,
    platformSettings: data?.platformSettings ?? null,
    settingsError: data?.settingsError ?? null,
    users,
    usersError: data?.usersError ?? null,
    loading: adminId !== null && state.key !== requestKey,
    error: belongsToAdmin ? state.error : null,
    realtimeConnected: adminId !== null && realtimeConnected,
    lastRealtimeSyncAt: adminId !== null ? lastRealtimeSyncAt : null,
    lastRealtimeTable: adminId !== null ? lastRealtimeTable : null,
    refresh,
  };
}
