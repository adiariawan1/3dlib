import type { LicenseType, RenderEngineType } from '../../types/database.types';

export interface MarketplaceAssetItem {
  id: string;
  seller_id?: string;
  title: string;
  slug: string;
  description: string | null;
  price: number;
  thumbnail_url: string;
  preview_images?: string[];
  blender_version: string;
  render_engine: RenderEngineType;
  poly_count: number | null;
  is_rigged: boolean;
  has_textures: boolean;
  license: LicenseType;
  created_at?: string;
  categories?: {
    id: number;
    name: string;
    slug: string;
  } | null;
  profiles?: {
    id: string;
    username: string;
    store_name: string | null;
    avatar_url?: string | null;
  } | null;
}

export type WorkspaceTab = 'cart' | 'downloads' | 'seller' | 'admin';

export type SellerStudioSection = 'overview' | 'upload' | 'assets' | 'ledger' | 'payout';

export type LibraryTab = 'collection' | 'orders';

export interface SimulatedOrderTarget {
  id: string;
  orderCode: string;
  totalAmount: number;
  itemCount?: number;
}
