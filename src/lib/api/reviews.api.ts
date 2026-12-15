import { supabase } from '../supabase/client';
import type {
  AssetRatingSummaryRow,
  AssetReviewRow,
} from '../../types/database.types';

export interface SaveReviewInput {
  reviewId?: string;
  assetId: string;
  buyerId: string;
  orderItemId: string;
  rating: number;
  title?: string;
  comment?: string;
}

async function requireAuthenticatedUserId(expectedUserId: string): Promise<string> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new Error('Sesi autentikasi tidak valid. Silakan masuk kembali.');
  }

  if (expectedUserId.trim() !== user.id) {
    throw new Error('Anda tidak memiliki izin mengubah ulasan milik akun lain.');
  }

  return user.id;
}

function normalizeText(value: string | undefined, maxLength: number): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed.slice(0, maxLength);
}

export async function fetchAssetReviews(assetId: string) {
  const { data, error } = await supabase
    .from('asset_reviews')
    .select(`
      id, asset_id, buyer_id, rating, title, comment, created_at, updated_at,
      profiles!asset_reviews_buyer_id_fkey ( id, username, full_name, avatar_url )
    `)
    .eq('asset_id', assetId)
    .order('created_at', { ascending: false });

  if (error) throw new Error('Gagal memuat ulasan aset.');
  return data;
}

export async function fetchAssetRatingSummary(
  assetId: string
): Promise<AssetRatingSummaryRow | null> {
  const { data, error } = await supabase
    .from('asset_rating_summary')
    .select('*')
    .eq('asset_id', assetId)
    .maybeSingle();

  if (error) throw new Error('Gagal memuat ringkasan penilaian.');
  return data;
}

export async function fetchRatingSummaries(
  assetIds: string[]
): Promise<AssetRatingSummaryRow[]> {
  if (assetIds.length === 0) return [];
  const { data, error } = await supabase
    .from('asset_rating_summary')
    .select('*')
    .in('asset_id', assetIds);

  if (error) throw new Error('Gagal memuat ringkasan penilaian.');
  return data;
}

export async function fetchReviewsForAssets(assetIds: string[], limit = 10) {
  if (assetIds.length === 0) return [];
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || 10, 1), 100);
  const { data, error } = await supabase
    .from('asset_reviews')
    .select(`
      id, asset_id, rating, title, comment, created_at,
      assets ( id, title, thumbnail_url ),
      profiles!asset_reviews_buyer_id_fkey ( id, username )
    `)
    .in('asset_id', assetIds)
    .order('created_at', { ascending: false })
    .limit(safeLimit);

  if (error) throw new Error('Gagal memuat ulasan terbaru.');
  return data;
}

export async function fetchBuyerReviews(buyerId: string): Promise<AssetReviewRow[]> {
  const { data, error } = await supabase
    .from('asset_reviews')
    .select('*')
    .eq('buyer_id', buyerId);

  if (error) throw new Error('Layanan ulasan sedang tidak tersedia.');
  return data;
}

export async function saveAssetReview(input: SaveReviewInput): Promise<AssetReviewRow> {
  const verifiedBuyerId = await requireAuthenticatedUserId(input.buyerId);

  if (!Number.isFinite(input.rating)) {
    throw new Error('Rating wajib bernilai 1 sampai 5 bintang');
  }
  const rating = Math.round(input.rating);
  if (rating < 1 || rating > 5) {
    throw new Error('Rating wajib bernilai 1 sampai 5 bintang');
  }

  const cleanAssetId = input.assetId.trim();
  const cleanOrderItemId = input.orderItemId.trim();
  if (!cleanAssetId || !cleanOrderItemId) {
    throw new Error('Referensi aset atau item pembelian tidak valid.');
  }

  const payload = {
    rating,
    title: normalizeText(input.title, 120),
    comment: normalizeText(input.comment, 2000),
  };

  if (input.reviewId) {
    const cleanReviewId = input.reviewId.trim();
    if (!cleanReviewId) {
      throw new Error('ID ulasan tidak valid.');
    }

    const { data, error } = await supabase
      .from('asset_reviews')
      .update(payload)
      .eq('id', cleanReviewId)
      .eq('buyer_id', verifiedBuyerId)
      .select()
      .single();

    if (error) {
      throw new Error('Gagal memperbarui ulasan. Silakan coba lagi.');
    }
    return data;
  }

  const { data, error } = await supabase
    .from('asset_reviews')
    .insert({
      ...payload,
      asset_id: cleanAssetId,
      buyer_id: verifiedBuyerId,
      order_item_id: cleanOrderItemId,
    })
    .select()
    .single();

  if (error) {
    throw new Error('Gagal mengirim ulasan. Pastikan Anda telah menyelesaikan pembelian aset ini.');
  }
  return data;
}

export async function deleteAssetReview(reviewId: string, buyerId: string): Promise<void> {
  const verifiedBuyerId = await requireAuthenticatedUserId(buyerId);
  const cleanReviewId = reviewId.trim();
  if (!cleanReviewId) {
    throw new Error('Ulasan tidak valid.');
  }

  const { error } = await supabase
    .from('asset_reviews')
    .delete()
    .eq('id', cleanReviewId)
    .eq('buyer_id', verifiedBuyerId);

  if (error) {
    throw new Error('Gagal menghapus ulasan. Silakan coba lagi.');
  }
}
