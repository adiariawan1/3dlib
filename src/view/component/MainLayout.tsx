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
import { fetchApprovedAssets, fetchCategories } from '../../lib/api/assets.api';
import type { CategoryRow, ProfileRow } from '../../types/database.types';
import type { MarketplaceAssetItem, WorkspaceTab } from './types';
import { CART_STORAGE_KEY } from './constants';
import { MarketplaceContext, type MarketplaceContextValue } from './marketplaceContext';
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
];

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

  // Sesi pengguna + langganan perubahan status autentikasi
  useEffect(() => {
    let cancelled = false;

    const syncProfile = () => {
      getCurrentProfile()
        .then((currentProfile) => resolveProfileWithOAuthIntent(currentProfile))
        .then((resolvedProfile) => {
          if (!cancelled) {
            setProfile(resolvedProfile);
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

  // Langganan Supabase Realtime agar perubahan aset, kategori, & ulasan langsung sinkron tanpa muat ulang
  useEffect(() => {
    if (!realtimeScope) return;

    return subscribeToTables(
      `marketplace-catalog-${realtimeScope}`,
      MARKETPLACE_REALTIME_TABLES,
      () => {
        setLastRealtimeSyncAt(new Date().toISOString());
        setCatalogVersion((version) => version + 1);
      },
      (connected) => {
        setRealtimeState({ scope: realtimeScope, connected });
      }
    );
  }, [realtimeScope]);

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
      setProfile(resolvedProfile);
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
