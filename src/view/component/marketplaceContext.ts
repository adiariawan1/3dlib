import { createContext, useContext } from 'react';
import type { CategoryRow, ProfileRow } from '../../types/database.types';
import type { MarketplaceAssetItem, WorkspaceTab } from './types';

export interface MarketplaceContextValue {
  profile: ProfileRow | null;
  sessionReady: boolean;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
  categories: CategoryRow[];
  assets: MarketplaceAssetItem[];
  loadingAssets: boolean;
  refreshCatalog: () => void;
  realtimeConnected: boolean;
  lastRealtimeSyncAt: string | null;
  selectedCategoryId: number | undefined;
  setSelectedCategoryId: (id: number | undefined) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  cart: MarketplaceAssetItem[];
  addToCart: (asset: MarketplaceAssetItem) => void;
  removeFromCart: (assetId: string) => void;
  clearCart: () => void;
  isInCart: (assetId: string) => boolean;
  openAssetDetail: (asset: MarketplaceAssetItem) => void;
  openWorkspace: (tab: WorkspaceTab) => void;
  openAuthModal: () => void;
}

export const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);

export function useMarketplace(): MarketplaceContextValue {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) {
    throw new Error('useMarketplace harus digunakan di dalam MainLayout');
  }
  return ctx;
}
