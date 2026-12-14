import { supabase } from '../supabase/client';
import type {
  AssetRow,
  CategoryRow,
  LicenseType,
  RenderEngineType,
} from '../../types/database.types';

export interface AssetFilter {
  categoryId?: number;
  search?: string;
}

export interface CreateAssetInput {
  sellerId: string;
  categoryId: number | null;
  title: string;
  description?: string;
  price: number;
  blenderVersion: string;
  renderEngine?: RenderEngineType;
  polyCount?: number | null;
  isRigged?: boolean;
  hasTextures?: boolean;
  license?: LicenseType;
  thumbnailFile: File;
  blendFile: File;
}

export interface UpdateAssetInput {
  category_id?: number | null;
  title?: string;
  description?: string | null;
  price?: number;
  blender_version?: string;
  render_engine?: RenderEngineType;
  poly_count?: number | null;
  is_rigged?: boolean;
  has_textures?: boolean;
  license?: LicenseType;
}

export async function fetchCategories(): Promise<CategoryRow[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .order('name', { ascending: true });

  if (error) throw error;
  return data;
}

export async function fetchApprovedAssets(filter?: AssetFilter) {
  let query = supabase
    .from('assets')
    .select(`
      id, title, slug, description, price, thumbnail_url,
      blender_version, render_engine, poly_count, is_rigged, has_textures, license, created_at,
      categories ( id, name, slug ),
      profiles!assets_seller_id_fkey ( id, username, store_name, avatar_url )
    `)
    .eq('status', 'approved')
    .order('created_at', { ascending: false });

  if (filter?.categoryId) {
    query = query.eq('category_id', filter.categoryId);
  }

  if (filter?.search && filter.search.trim() !== '') {
    query = query.ilike('title', `%${filter.search.trim()}%`);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function fetchAssetBySlug(slug: string) {
  const { data, error } = await supabase
    .from('assets')
    .select(`
      *,
      categories ( id, name, slug ),
      profiles!assets_seller_id_fkey ( id, username, store_name, avatar_url, bio )
    `)
    .eq('slug', slug)
    .single();

  if (error) throw error;
  return data;
}

export async function fetchSellerAssets(sellerId: string): Promise<AssetRow[]> {
  const { data, error } = await supabase
    .from('assets')
    .select('*')
    .eq('seller_id', sellerId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
}

export async function createSellerAsset(input: CreateAssetInput): Promise<AssetRow> {
  const timestamp = Date.now();
  const cleanSlug = input.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const slug = `${cleanSlug}-${timestamp}`;

  const thumbPath = `${input.sellerId}/${timestamp}-${input.thumbnailFile.name}`;
  const { error: thumbError } = await supabase.storage
    .from('thumbnails')
    .upload(thumbPath, input.thumbnailFile);

  if (thumbError) throw thumbError;

  const { data: publicThumb } = supabase.storage
    .from('thumbnails')
    .getPublicUrl(thumbPath);

  const assetPath = `${input.sellerId}/${timestamp}-${input.blendFile.name}`;
  const { error: assetError } = await supabase.storage
    .from('asset-files')
    .upload(assetPath, input.blendFile);

  if (assetError) throw assetError;

  const { data: newAsset, error: dbError } = await supabase
    .from('assets')
    .insert({
      seller_id: input.sellerId,
      category_id: input.categoryId,
      title: input.title,
      slug,
      description: input.description ?? null,
      price: input.price,
      thumbnail_url: publicThumb.publicUrl,
      file_path: assetPath,
      file_size_bytes: input.blendFile.size,
      blender_version: input.blenderVersion,
      render_engine: input.renderEngine ?? 'Both',
      poly_count: input.polyCount ?? null,
      is_rigged: input.isRigged ?? false,
      has_textures: input.hasTextures ?? true,
      license: input.license ?? 'personal',
      status: 'pending_review',
    })
    .select()
    .single();

  if (dbError) throw dbError;
  return newAsset;
}

export async function updateSellerAsset(
  assetId: string,
  sellerId: string,
  updates: UpdateAssetInput
): Promise<AssetRow> {
  const { data, error } = await supabase
    .from('assets')
    .update({
      ...updates,
      status: 'pending_review',
      updated_at: new Date().toISOString(),
    })
    .eq('id', assetId)
    .eq('seller_id', sellerId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteSellerAsset(
  assetId: string,
  sellerId: string,
  filePath: string
): Promise<void> {
  await supabase.storage.from('asset-files').remove([filePath]);

  const { error } = await supabase
    .from('assets')
    .delete()
    .eq('id', assetId)
    .eq('seller_id', sellerId);

  if (error) throw error;
}