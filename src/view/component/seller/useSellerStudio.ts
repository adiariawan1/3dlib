import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchSellerAssets } from '../../../lib/api/assets.api';
import {
  computeSellerBalanceSummary,
  fetchSellerLedgerDetails,
  fetchSellerPayoutRequests,
  type SellerBalanceSummary,
} from '../../../lib/api/orders.api';
import { fetchRatingSummaries, fetchReviewsForAssets } from '../../../lib/api/reviews.api';
import { getErrorMessage } from '../../../lib/format';
import { subscribeToTables, type RealtimeTable } from '../../../lib/supabase/realtime';
import type {
  AssetRatingSummaryRow,
  AssetRow,
  PayoutRequestRow,
} from '../../../types/database.types';

const SELLER_REALTIME_TABLES: RealtimeTable[] = [
  'assets',
  'seller_ledgers',
  'payout_requests',
  'asset_reviews',
];

export type SellerLedgerDetail = Awaited<ReturnType<typeof fetchSellerLedgerDetails>>[number];
export type SellerAssetReview = Awaited<ReturnType<typeof fetchReviewsForAssets>>[number];

export interface SellerStudioData {
  assets: AssetRow[];
  ledgers: SellerLedgerDetail[];
  payouts: PayoutRequestRow[];
  ratings: AssetRatingSummaryRow[];
  recentReviews: SellerAssetReview[];
}

export interface SellerStudioState {
  data: SellerStudioData | null;
  balance: SellerBalanceSummary | null;
  loading: boolean;
  error: string | null;
  realtimeConnected: boolean;
  refresh: () => void;
}

interface InternalState {
  key: string;
  data: SellerStudioData | null;
  error: string | null;
}

async function loadSellerStudio(sellerId: string): Promise<SellerStudioData> {
  const [assets, ledgers, payouts] = await Promise.all([
    fetchSellerAssets(sellerId),
    fetchSellerLedgerDetails(sellerId),
    fetchSellerPayoutRequests(sellerId),
  ]);

  const assetIds = assets.map((asset) => asset.id);
  // Data ulasan bersifat opsional: dasbor tetap berjalan bila migrasi asset_reviews belum diterapkan.
  const [ratings, recentReviews] = await Promise.all([
    fetchRatingSummaries(assetIds).catch(() => []),
    fetchReviewsForAssets(assetIds, 6).catch(() => []),
  ]);

  return { assets, ledgers, payouts, ratings, recentReviews };
}

export function useSellerStudio(sellerId: string | null): SellerStudioState {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<InternalState>({ key: '', data: null, error: null });
  const [realtimeState, setRealtimeState] = useState<{ scope: string; connected: boolean }>({
    scope: '',
    connected: false,
  });

  const requestKey = sellerId ? `${sellerId}|${version}` : '';

  useEffect(() => {
    if (!sellerId) return;

    return subscribeToTables(
      `seller-studio-${sellerId}`,
      SELLER_REALTIME_TABLES,
      () => {
        setVersion((current) => current + 1);
      },
      (connected) => {
        setRealtimeState({ scope: sellerId, connected });
      }
    );
  }, [sellerId]);

  useEffect(() => {
    if (!sellerId) return;
    let cancelled = false;

    loadSellerStudio(sellerId)
      .then((data) => {
        if (!cancelled) setState({ key: requestKey, data, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState((prev) => ({
            key: requestKey,
            data: prev.key.startsWith(`${sellerId}|`) ? prev.data : null,
            error: getErrorMessage(err, 'Gagal memuat data studio kreator'),
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sellerId, requestKey]);

  const belongsToSeller = sellerId !== null && state.key.startsWith(`${sellerId}|`);
  const data = belongsToSeller ? state.data : null;

  const balance = useMemo(
    () => (data ? computeSellerBalanceSummary(data.ledgers, data.payouts) : null),
    [data]
  );

  const refresh = useCallback(() => setVersion((current) => current + 1), []);

  const realtimeConnected =
    sellerId !== null && realtimeState.scope === sellerId && realtimeState.connected;

  return {
    data,
    balance,
    loading: sellerId !== null && !belongsToSeller,
    error: belongsToSeller ? state.error : null,
    realtimeConnected,
    refresh,
  };
}
