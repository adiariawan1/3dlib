import { supabase } from '../supabase/client';
import type {
  OrderRow,
  PayoutRequestRow,
  SellerLedgerRow,
} from '../../types/database.types';

export interface CheckoutItemInput {
  assetId: string;
  sellerId: string;
  price: number;
}

export interface CreatePayoutInput {
  sellerId: string;
  amount: number;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export interface SellerBalanceSummary {
  totalEarnedNet: number;
  totalWithdrawn: number;
  pendingPayoutAmount: number;
  availableBalance: number;
}

const PLATFORM_FEE_RATE = 0.1;

export async function createOrder(
  buyerId: string,
  items: CheckoutItemInput[],
  paymentMethod: string
): Promise<OrderRow> {
  if (items.length === 0) {
    throw new Error('Keranjang belanja tidak boleh kosong');
  }

  const totalAmount = items.reduce((sum, item) => sum + item.price, 0);
  const platformFeeTotal = Math.round(totalAmount * PLATFORM_FEE_RATE);
  const orderCode = `ORD-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

  const { data: order, error: orderError } = await supabase
    .from('orders')
    .insert({
      order_code: orderCode,
      buyer_id: buyerId,
      total_amount: totalAmount,
      platform_fee_total: platformFeeTotal,
      payment_method: paymentMethod,
      status: 'pending',
    })
    .select()
    .single();

  if (orderError) throw orderError;

  const orderItemsPayload = items.map((item) => {
    const fee = Math.round(item.price * PLATFORM_FEE_RATE);
    return {
      order_id: order.id,
      asset_id: item.assetId,
      seller_id: item.sellerId,
      price_at_purchase: item.price,
      platform_fee: fee,
      seller_net_amount: item.price - fee,
    };
  });

  const { error: itemsError } = await supabase
    .from('order_items')
    .insert(orderItemsPayload);

  if (itemsError) throw itemsError;

  return order;
}

export async function fetchBuyerOrders(buyerId: string) {
  const { data, error } = await supabase
    .from('orders')
    .select(`
      id, order_code, total_amount, status, payment_method, paid_at, created_at,
      order_items (
        id, price_at_purchase, download_count,
        assets ( id, title, slug, thumbnail_url, file_path, blender_version )
      )
    `)
    .eq('buyer_id', buyerId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
}

export async function getAssetDownloadUrl(filePath: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from('asset-files')
    .createSignedUrl(filePath, 60);

  if (error || !data) {
    throw error ?? new Error('Gagal membuat tautan unduhan sementara');
  }

  return data.signedUrl;
}

export async function downloadPurchasedAsset(
  orderItemId: string,
  filePath: string
): Promise<string> {
  const signedUrl = await getAssetDownloadUrl(filePath);

  const { error } = await supabase.rpc('increment_download_count', {
    p_order_item_id: orderItemId,
  });

  if (error) throw error;
  return signedUrl;
}

export async function fetchSellerLedgers(sellerId: string): Promise<SellerLedgerRow[]> {
  const { data, error } = await supabase
    .from('seller_ledgers')
    .select('*')
    .eq('seller_id', sellerId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
}

export async function fetchSellerPayoutRequests(
  sellerId: string
): Promise<PayoutRequestRow[]> {
  const { data, error } = await supabase
    .from('payout_requests')
    .select('*')
    .eq('seller_id', sellerId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
}

export async function requestSellerPayout(
  input: CreatePayoutInput
): Promise<PayoutRequestRow> {
  const { data, error } = await supabase
    .from('payout_requests')
    .insert({
      seller_id: input.sellerId,
      amount: input.amount,
      bank_name: input.bankName,
      account_number: input.accountNumber,
      account_holder: input.accountHolder,
      status: 'pending',
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function getSellerBalanceSummary(
  sellerId: string
): Promise<SellerBalanceSummary> {
  const [ledgers, payouts] = await Promise.all([
    fetchSellerLedgers(sellerId),
    fetchSellerPayoutRequests(sellerId),
  ]);

  const totalEarnedNet = ledgers
    .filter((entry) => entry.entry_type === 'sale')
    .reduce((sum, entry) => sum + Number(entry.net_amount), 0);

  const totalWithdrawn = payouts
    .filter((payout) => payout.status === 'paid')
    .reduce((sum, payout) => sum + Number(payout.amount), 0);

  const pendingPayoutAmount = payouts
    .filter((payout) => payout.status === 'pending' || payout.status === 'approved')
    .reduce((sum, payout) => sum + Number(payout.amount), 0);

  const currentLedgerBalance = ledgers.reduce(
    (sum, entry) => sum + Number(entry.net_amount),
    0
  );

  return {
    totalEarnedNet,
    totalWithdrawn,
    pendingPayoutAmount,
    availableBalance: Math.max(0, currentLedgerBalance - pendingPayoutAmount),
  };
}