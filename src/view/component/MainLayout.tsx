import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { supabase } from '../../lib/supabase/client';
import { getCurrentProfile } from '../../lib/auth/auth.service';
import { fetchApprovedAssets, fetchCategories } from '../../lib/api/assets.api';
import type { CategoryRow, ProfileRow } from '../../types/database.types';
import type { MarketplaceAssetItem, WorkspaceTab } from './types';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { AssetDetailModal } from './AssetDetailModal';
import { AuthModal } from './AuthModal';
import { WorkspaceDrawer } from './WorkspaceDrawer';

interface MarketplaceContextValue {
  profile: ProfileRow | null;
  categories: CategoryRow[];
  assets: MarketplaceAssetItem[];
  loadingAssets: boolean;
  selectedCategoryId: number | undefined;
  setSelectedCategoryId: (id: number | undefined) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  cart: MarketplaceAssetItem[];
  addToCart: (asset: MarketplaceAssetItem) => void;
  isInCart: (assetId: string) => boolean;
  openAssetDetail: (asset: MarketplaceAssetItem) => void;
  openWorkspace: (tab: WorkspaceTab) => void;
  openAuthModal: () => void;
}

const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);

export function useMarketplace(): MarketplaceContextValue {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) {
    throw new Error('useMarketplace harus digunakan di dalam MainLayout');
  }
  return ctx;
}

const CART_STORAGE_KEY = '3dlib_dynamic_cart';

interface MainLayoutProps {
  children: ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [assets, setAssets] = useState<MarketplaceAssetItem[]>([]);
  const [loadingAssets, setLoadingAssets] = useState(true);

  const [selectedCategoryId, setSelectedCategoryId] = useState<number | undefined>(
    undefined
  );
  const [searchQuery, setSearchQuery] = useState('');

  const [cart, setCart] = useState<MarketplaceAssetItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as MarketplaceAssetItem[]) : [];
    } catch {
      return [];
    }
  });

  const [selectedAsset, setSelectedAsset] = useState<MarketplaceAssetItem | null>(
    null
  );
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('cart');

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Abaikan jika penyimpanan lokal peramban penuh
    }
  }, [cart]);

  const loadUserSession = useCallback(async () => {
    try {
      const currentProfile = await getCurrentProfile();
      setProfile(currentProfile);
    } catch {
      setProfile(null);
    }
  }, []);

  const loadCatalogData = useCallback(async () => {
    setLoadingAssets(true);
    try {
      const [cats, approved] = await Promise.all([
        fetchCategories(),
        fetchApprovedAssets({
          categoryId: selectedCategoryId,
          search: searchQuery,
        }),
      ]);

      setCategories(cats);
      setAssets((approved ?? []) as unknown as MarketplaceAssetItem[]);
    } catch {
      setAssets([]);
    } finally {
      setLoadingAssets(false);
    }
  }, [selectedCategoryId, searchQuery]);

  useEffect(() => {
    void loadUserSession();
    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      void loadUserSession();
    });
    return () => {
      listener.subscription.unsubscribe();
    };
  }, [loadUserSession]);

  useEffect(() => {
    void loadCatalogData();
  }, [loadCatalogData]);

  const addToCart = useCallback((asset: MarketplaceAssetItem) => {
    setCart((prev) => {
      if (prev.some((item) => item.id === asset.id)) return prev;
      return [...prev, asset];
    });
    setWorkspaceTab('cart');
    setWorkspaceOpen(true);
  }, []);

  const isInCart = useCallback(
    (assetId: string) => cart.some((item) => item.id === assetId),
    [cart]
  );

  const openWorkspace = useCallback((tab: WorkspaceTab) => {
    setWorkspaceTab(tab);
    setWorkspaceOpen(true);
  }, []);

  return (
    <MarketplaceContext.Provider
      value={{
        profile,
        categories,
        assets,
        loadingAssets,
        selectedCategoryId,
        setSelectedCategoryId,
        searchQuery,
        setSearchQuery,
        cart,
        addToCart,
        isInCart,
        openAssetDetail: setSelectedAsset,
        openWorkspace,
        openAuthModal: () => setAuthModalOpen(true),
      }}
    >
      <div className="flex min-h-screen flex-col bg-[#161b14] text-neutral-100">
        <Navbar
          categories={categories}
          selectedCategoryId={selectedCategoryId}
          onSelectCategory={setSelectedCategoryId}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          cartCount={cart.length}
          profile={profile}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenWorkspace={openWorkspace}
        />

        <main className="flex-1">{children}</main>

        <Footer />

        <AssetDetailModal
          asset={selectedAsset}
          onClose={() => setSelectedAsset(null)}
          onAddToCart={addToCart}
        />

        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={loadUserSession}
        />

        <WorkspaceDrawer
          isOpen={workspaceOpen}
          activeTab={workspaceTab}
          onChangeTab={setWorkspaceTab}
          onClose={() => setWorkspaceOpen(false)}
          profile={profile}
          categories={categories}
          cart={cart}
          onRemoveFromCart={(assetId) =>
            setCart((prev) => prev.filter((item) => item.id !== assetId))
          }
          onClearCart={() => setCart([])}
          onOpenAuth={() => setAuthModalOpen(true)}
          onRefreshCatalog={loadCatalogData}
          onLoggedOut={() => setProfile(null)}
        />
      </div>
    </MarketplaceContext.Provider>
  );
}