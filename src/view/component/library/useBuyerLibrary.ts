import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchBuyerOrders } from '../../../lib/api/orders.api';
import { fetchBuyerReviews } from '../../../lib/api/reviews.api';
import { getErrorMessage } from '../../../lib/format';
import { subscribeToTables, type RealtimeTable } from '../../../lib/supabase/realtime';
import type { AssetReviewRow } from '../../../types/database.types';

const BUYER_REALTIME_TABLES: RealtimeTable[] = ['orders', 'order_items', 'asset_reviews'];

export type BuyerOrderDetail = Awaited<ReturnType<typeof fetchBuyerOrders>>[number];
export type BuyerOrderItemDetail = BuyerOrderDetail['order_items'][number];

export interface PurchasedAssetEntry {
  orderId: string;
  orderCode: string;
  paidAt: string | null;
  orderCreatedAt: string;
  orderItem: BuyerOrderItemDetail;
  review: AssetReviewRow | null;
}

export interface BuyerLibraryState {
  orders: BuyerOrderDetail[];
  reviews: AssetReviewRow[];
  purchasedAssets: PurchasedAssetEntry[];
  loading: boolean;
  error: string | null;
  reviewsWarning: string | null;
  realtimeConnected: boolean;
  refresh: () => void;
}

interface InternalState {
  key: string;
  orders: BuyerOrderDetail[];
  reviews: AssetReviewRow[];
  error: string | null;
  reviewsWarning: string | null;
}

export function useBuyerLibrary(buyerId: string | null): BuyerLibraryState {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<InternalState>({
    key: '',
    orders: [],
    reviews: [],
    error: null,
    reviewsWarning: null,
  });
  const [realtimeState, setRealtimeState] = useState<{ scope: string; connected: boolean }>({
    scope: '',
    connected: false,
  });

  const requestKey = buyerId ? `${buyerId}|${version}` : '';

  useEffect(() => {
    if (!buyerId) return;

    return subscribeToTables(
      `buyer-library-${buyerId}`,
      BUYER_REALTIME_TABLES,
      () => {
        setVersion((current) => current + 1);
      },
      (connected) => {
        setRealtimeState({ scope: buyerId, connected });
      }
    );
  }, [buyerId]);

  useEffect(() => {
    if (!buyerId) return;
    let cancelled = false;

    const reviewsPromise = fetchBuyerReviews(buyerId)
      .then((rows) => ({ rows, warning: null as string | null }))
      .catch((err: unknown) => ({
        rows: [] as AssetReviewRow[],
        warning: getErrorMessage(
          err,
          'Tabel ulasan belum siap. Pastikan migrasi SQL asset_reviews sudah dijalankan.'
        ),
      }));

    Promise.all([fetchBuyerOrders(buyerId), reviewsPromise])
      .then(([orders, reviewsResult]) => {
        if (!cancelled) {
          setState({
            key: requestKey,
            orders,
            reviews: reviewsResult.rows,
            error: null,
            reviewsWarning: reviewsResult.warning,
          });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState((prev) => ({
            key: requestKey,
            orders: prev.key.startsWith(`${buyerId}|`) ? prev.orders : [],
            reviews: prev.key.startsWith(`${buyerId}|`) ? prev.reviews : [],
            error: getErrorMessage(err, 'Gagal memuat pustaka pembelian Anda'),
            reviewsWarning: null,
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [buyerId, requestKey]);

  const belongsToBuyer = buyerId !== null && state.key.startsWith(`${buyerId}|`);
  const orders = useMemo(() => (belongsToBuyer ? state.orders : []), [belongsToBuyer, state.orders]);
  const reviews = useMemo(
    () => (belongsToBuyer ? state.reviews : []),
    [belongsToBuyer, state.reviews]
  );

  const purchasedAssets = useMemo<PurchasedAssetEntry[]>(() => {
    const reviewByAssetId = new Map(reviews.map((review) => [review.asset_id, review]));
    const reviewByOrderItemId = new Map(reviews.map((review) => [review.order_item_id, review]));

    const entries: PurchasedAssetEntry[] = [];
    for (const order of orders) {
      if (order.status !== 'paid') continue;
      for (const item of order.order_items) {
        entries.push({
          orderId: order.id,
          orderCode: order.order_code,
          paidAt: order.paid_at,
          orderCreatedAt: order.created_at,
          orderItem: item,
          review:
            reviewByOrderItemId.get(item.id) ??
            reviewByAssetId.get(item.asset_id) ??
            null,
        });
      }
    }
    return entries;
  }, [orders, reviews]);

  const refresh = useCallback(() => setVersion((current) => current + 1), []);

  const realtimeConnected =
    buyerId !== null && realtimeState.scope === buyerId && realtimeState.connected;

  return {
    orders,
    reviews,
    purchasedAssets,
    loading: buyerId !== null && !belongsToBuyer,
    error: belongsToBuyer ? state.error : null,
    reviewsWarning: belongsToBuyer ? state.reviewsWarning : null,
    realtimeConnected,
    refresh,
  };
}
