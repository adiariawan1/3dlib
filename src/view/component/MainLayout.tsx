import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { supabase } from '../../lib/supabase/client';
import { subscribeToTables, type RealtimeTable } from '../../lib/supabase/realtime';
import {
  activateSellerStudio,
  consumeOAuthRoleIntent,
  getCurrentProfile,
  logoutUser,
} from '../../lib/auth/auth.service';
import { fetchPlatformSettings } from '../../lib/api/admin.api';
import { fetchApprovedAssets, fetchCategories } from '../../lib/api/assets.api';
import type { CategoryRow, PlatformSettingsRow, ProfileRow } from '../../types/database.types';
import type { MarketplaceAssetItem, WorkspaceTab } from './types';
import { CART_STORAGE_KEY } from './constants';
import {
  DEFAULT_PLATFORM_SETTINGS,
  MarketplaceContext,
  type MarketplaceContextValue,
} from './marketplaceContext';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { AssetDetailModal } from './AssetDetailModal';
import { AuthModal } from './AuthModal';
import { WorkspaceDrawer } from './WorkspaceDrawer';

interface MainLayoutProps {
  children?: ReactNode;
}

interface CatalogState {
  key: string;
  assets: MarketplaceAssetItem[];
}

interface RealtimeConnectionState {
  scope: string;
  connected: boolean;
}

const MARKETPLACE_REALTIME_TABLES: RealtimeTable[] = [
  'assets',
  'categories',
  'asset_reviews',
  'platform_settings',
  'profiles',
];

const BANNED_ACCOUNT_MESSAGE = 'Akun Anda telah dinonaktifkan oleh pengelola.';

let pendingSellerUpgrade: Promise<ProfileRow | null> | null = null;

async function resolveProfileWithOAuthIntent(
  currentProfile: ProfileRow | null
): Promise<ProfileRow | null> {
  if (!currentProfile) return null;

  if (pendingSellerUpgrade) {
    const upgraded = await pendingSellerUpgrade;
    if (upgraded && upgraded.id === currentProfile.id) {
      return upgraded;
    }
  }

  const intent = consumeOAuthRoleIntent();
  if (intent?.role === 'seller' && currentProfile.role === 'buyer') {
    const candidateName = (
      intent.storeName ||
      currentProfile.store_name ||
      currentProfile.username ||
      ''
    ).trim();
    const safeStoreName = candidateName.length >= 2 ? candidateName : 'Studio Kreator';

    const upgradePromise = activateSellerStudio(safeStoreName)
      .catch(() => null)
      .finally(() => {
        if (pendingSellerUpgrade === upgradePromise) {
          pendingSellerUpgrade = null;
        }
      });

    pendingSellerUpgrade = upgradePromise;
    const upgraded = await upgradePromise;
    return upgraded ?? currentProfile;
  }

  return currentProfile;
}

export function MainLayout({ children }: MainLayoutProps) {
  const location = useLocation();

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettingsRow>(
    DEFAULT_PLATFORM_SETTINGS
  );
  const [settingsVersion, setSettingsVersion] = useState(0);
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [catalog, setCatalog] = useState<CatalogState>({ key: '', assets: [] });
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [realtimeState, setRealtimeState] = useState<RealtimeConnectionState>({
    scope: '',
    connected: false,
  });
  const [lastRealtimeSyncAt, setLastRealtimeSyncAt] = useState<string | null>(null);

  const [selectedCategoryId, setSelectedCategoryId] = useState<number | undefined>(undefined);
  const [searchQuery, setSearchQuery] = useState('');

  const [cart, setCart] = useState<MarketplaceAssetItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      if (!saved) return [];
      const parsed: unknown = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is MarketplaceAssetItem =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as Record<string, unknown>).id === 'string' &&
          typeof (item as Record<string, unknown>).title === 'string' &&
          Number.isFinite(Number((item as Record<string, unknown>).price)) &&
          Number((item as Record<string, unknown>).price) >= 0
      );
    } catch {
      return [];
    }
  });

  const [selectedAsset, setSelectedAsset] = useState<MarketplaceAssetItem | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('cart');

  const filterKey = `${selectedCategoryId ?? 'all'}|${searchQuery.trim()}`;
  const catalogKey = `${filterKey}|${catalogVersion}`;
  const loadingAssets = !catalog.key.startsWith(`${filterKey}|`);
  const realtimeScope = sessionReady ? (profile?.id ?? 'guest') : '';
  const realtimeConnected =
    realtimeScope !== '' &&
    realtimeState.scope === realtimeScope &&
    realtimeState.connected;

  // Sinkronisasi keranjang ke localStorage (sistem eksternal, tanpa setState)
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Abaikan jika penyimpanan lokal peramban penuh
    }
  }, [cart]);

  // Sesi pengguna + langganan perubahan status autentikasi + proteksi akun nonaktif
  useEffect(() => {
    let cancelled = false;

    const syncProfile = () => {
      getCurrentProfile()
        .then((currentProfile) => resolveProfileWithOAuthIntent(currentProfile))
        .then(async (resolvedProfile) => {
          if (resolvedProfile && resolvedProfile.is_active === false) {
            await logoutUser().catch(() => {});
            if (!cancelled) {
              setProfile(null);
              setWorkspaceOpen(false);
              setAccountNotice(BANNED_ACCOUNT_MESSAGE);
              setSessionReady(true);
            }
            return;
          }
          if (!cancelled) {
            setProfile(resolvedProfile);
            if (resolvedProfile) {
              setAccountNotice(null);
            }
            setSessionReady(true);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setProfile(null);
            setSessionReady(true);
          }
        });
    };

    syncProfile();
    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      // Ditunda agar tidak memanggil Supabase di dalam callback auth (hindari deadlock)
      setTimeout(syncProfile, 0);
    });

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, []);

  // Pengaturan platform dinamis (persentase potongan, minimal penarikan, regulasi)
  useEffect(() => {
    let cancelled = false;
    fetchPlatformSettings()
      .then((settings) => {
        if (!cancelled) setPlatformSettings(settings);
      })
      .catch(() => {
        if (!cancelled) setPlatformSettings(DEFAULT_PLATFORM_SETTINGS);
      });
    return () => {
      cancelled = true;
    };
  }, [settingsVersion]);

  // Langganan Realtime untuk katalog, kategori, ulasan, pengaturan platform, & status aktif akun
  useEffect(() => {
    if (!realtimeScope) return;
    let cancelled = false;
    const signedInUserId = profile?.id ?? null;

    const unsubscribe = subscribeToTables(
      `marketplace-catalog-${realtimeScope}`,
      MARKETPLACE_REALTIME_TABLES,
      (payload) => {
        if (payload.table === 'platform_settings') {
          setSettingsVersion((version) => version + 1);
          return;
        }

        if (payload.table === 'profiles') {
          if (!signedInUserId) return;
          getCurrentProfile()
            .then(async (latest) => {
              if (cancelled) return;
              if (!latest || latest.is_active === false) {
                await logoutUser().catch(() => {});
                if (!cancelled) {
                  setProfile(null);
                  setWorkspaceOpen(false);
                  setAccountNotice(BANNED_ACCOUNT_MESSAGE);
                }
                return;
              }
              setProfile(latest);
            })
            .catch(async () => {
              // Bila baris profil telah dihapus oleh admin, keluarkan sesi secara otomatis
              await logoutUser().catch(() => {});
              if (!cancelled) {
                setProfile(null);
                setWorkspaceOpen(false);
                setAccountNotice(BANNED_ACCOUNT_MESSAGE);
              }
            });
          return;
        }

        setLastRealtimeSyncAt(new Date().toISOString());
        setCatalogVersion((version) => version + 1);
      },
      (connected) => {
        setRealtimeState({ scope: realtimeScope, connected });
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [realtimeScope, profile?.id]);

  // Daftar kategori
  useEffect(() => {
    let cancelled = false;
    fetchCategories()
      .then((cats) => {
        if (!cancelled) setCategories(cats);
      })
      .catch(() => {
        if (!cancelled) setCategories([]);
      });
    return () => {
      cancelled = true;
    };
  }, [catalogVersion]);

  // Katalog aset approved sesuai filter aktif
  useEffect(() => {
    let cancelled = false;
    fetchApprovedAssets({ categoryId: selectedCategoryId, search: searchQuery })
      .then((approved) => {
        if (!cancelled) {
          setCatalog({
            key: catalogKey,
            assets: (approved ?? []) as unknown as MarketplaceAssetItem[],
          });
        }
      })
      .catch(() => {
        if (!cancelled) setCatalog({ key: catalogKey, assets: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [catalogKey, selectedCategoryId, searchQuery]);

  // Gulir ke anchor (#home, #collections, ...) setelah navigasi antarhalaman
  useEffect(() => {
    if (!location.hash) {
      window.scrollTo({ top: 0 });
      return;
    }
    const timer = window.setTimeout(() => {
      document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [location.pathname, location.hash]);

  const refreshProfile = useCallback(async () => {
    try {
      const currentProfile = await getCurrentProfile();
      const resolvedProfile = await resolveProfileWithOAuthIntent(currentProfile);
      if (resolvedProfile && resolvedProfile.is_active === false) {
        await logoutUser().catch(() => {});
        setProfile(null);
        setWorkspaceOpen(false);
        setAccountNotice(BANNED_ACCOUNT_MESSAGE);
        return;
      }
      setProfile(resolvedProfile);
      if (resolvedProfile) {
        setAccountNotice(null);
      }
    } catch {
      setProfile(null);
    } finally {
      setSessionReady(true);
    }
  }, []);

  const logout = useCallback(async () => {
    await logoutUser();
    setProfile(null);
    setWorkspaceOpen(false);
  }, []);

  const refreshCatalog = useCallback(() => {
    setCatalogVersion((version) => version + 1);
  }, []);

  const addToCart = useCallback(
    (asset: MarketplaceAssetItem) => {
      const ownerId = asset.seller_id ?? asset.profiles?.id;
      if (profile && ownerId && ownerId === profile.id) {
        setSelectedAsset(asset);
        return;
      }
      setCart((prev) => (prev.some((item) => item.id === asset.id) ? prev : [...prev, asset]));
      setWorkspaceTab('cart');
      setWorkspaceOpen(true);
    },
    [profile]
  );

  const removeFromCart = useCallback((assetId: string) => {
    setCart((prev) => prev.filter((item) => item.id !== assetId));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const isInCart = useCallback(
    (assetId: string) => cart.some((item) => item.id === assetId),
    [cart]
  );

  const openWorkspace = useCallback((tab: WorkspaceTab) => {
    setWorkspaceTab(tab);
    setWorkspaceOpen(true);
  }, []);

  const openAuthModal = useCallback(() => setAuthModalOpen(true), []);

  const resolvedSelectedAsset = useMemo(
    () =>
      selectedAsset
        ? (catalog.assets.find((item) => item.id === selectedAsset.id) ?? selectedAsset)
        : null,
    [selectedAsset, catalog.assets]
  );

  const contextValue = useMemo<MarketplaceContextValue>(
    () => ({
      profile,
      sessionReady,
      refreshProfile,
      logout,
      platformSettings,
      categories,
      assets: catalog.assets,
      loadingAssets,
      refreshCatalog,
      realtimeConnected,
      lastRealtimeSyncAt,
      selectedCategoryId,
      setSelectedCategoryId,
      searchQuery,
      setSearchQuery,
      cart,
      addToCart,
      removeFromCart,
      clearCart,
      isInCart,
      openAssetDetail: setSelectedAsset,
      openWorkspace,
      openAuthModal,
    }),
    [
      profile,
      sessionReady,
      refreshProfile,
      logout,
      platformSettings,
      categories,
      catalog.assets,
      loadingAssets,
      refreshCatalog,
      realtimeConnected,
      lastRealtimeSyncAt,
      selectedCategoryId,
      searchQuery,
      cart,
      addToCart,
      removeFromCart,
      clearCart,
      isInCart,
      openWorkspace,
      openAuthModal,
    ]
  );

  return (
    <MarketplaceContext.Provider value={contextValue}>
      <div className="flex min-h-screen flex-col bg-transparent text-neutral-100">
        <Navbar
          categories={categories}
          selectedCategoryId={selectedCategoryId}
          onSelectCategory={setSelectedCategoryId}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          cartCount={cart.length}
          profile={profile}
          onOpenAuth={openAuthModal}
          onOpenWorkspace={openWorkspace}
          onLogout={logout}
        />

        {accountNotice && (
          <div className="border-b border-red-400/30 bg-red-950/80 px-4 py-2.5 text-xs text-red-100">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
              <span>{accountNotice}</span>
              <button
                type="button"
                onClick={() => setAccountNotice(null)}
                aria-label="Tutup pemberitahuan"
                className="rounded-lg px-2 py-0.5 text-red-200 transition hover:bg-white/10"
              >
                ×
              </button>
            </div>
          </div>
        )}

        <main className="flex-1">{children ?? <Outlet />}</main>

        <Footer />

        <AssetDetailModal
          asset={resolvedSelectedAsset}
          onClose={() => setSelectedAsset(null)}
          onAddToCart={addToCart}
        />

        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={refreshProfile}
        />

        <WorkspaceDrawer
          isOpen={workspaceOpen}
          activeTab={workspaceTab}
          onChangeTab={setWorkspaceTab}
          onClose={() => setWorkspaceOpen(false)}
          profile={profile}
          cart={cart}
          onRemoveFromCart={removeFromCart}
          onClearCart={clearCart}
          onOpenAuth={openAuthModal}
          onRefreshCatalog={refreshCatalog}
          onLogout={logout}
        />
      </div>
    </MarketplaceContext.Provider>
  );
}
