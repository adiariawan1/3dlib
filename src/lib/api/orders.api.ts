import { supabase } from '../supabase/client';
import { fetchPlatformSettings } from './admin.api';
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

const FALLBACK_PLATFORM_FEE_PERCENT = 10;
const FALLBACK_MIN_PAYOUT_AMOUNT = 10000;
const MAX_PAYMENT_METHOD_LENGTH = 80;

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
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
    throw new Error('Identitas pengguna tidak cocok dengan sesi aktif.');
  }

  return user.id;
}

function assertSafeStoragePath(filePath: string): string {
  const cleaned = filePath.trim();
  if (!cleaned || cleaned.startsWith('/') || cleaned.includes('..')) {
    throw new Error('Lokasi berkas aset tidak valid.');
  }
  return cleaned;
}

function generateOrderCode(): string {
  const randomSuffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()
      : String(Math.floor(100000 + Math.random() * 900000));
  return `ORD-${Date.now()}-${randomSuffix}`;
}

export async function createOrder(
  buyerId: string,
  items: CheckoutItemInput[],
  paymentMethod: string
): Promise<OrderRow> {
  const verifiedBuyerId = await requireAuthenticatedUserId(buyerId);

  const uniqueAssetIds = Array.from(
    new Set(items.map((item) => item.assetId.trim()).filter((id) => id.length > 0))
  );

  if (uniqueAssetIds.length === 0) {
    throw new Error('Keranjang belanja tidak boleh kosong');
  }

  // Ambil harga & seller_id asli dari database serta persentase potongan platform aktif
  const [assetsResult, settings] = await Promise.all([
    supabase
      .from('assets')
      .select('id, seller_id, title, price, status')
      .in('id', uniqueAssetIds)
      .eq('status', 'published'),
    fetchPlatformSettings().catch(() => null),
  ]);

  const { data: liveAssets, error: assetsError } = assetsResult;

  if (assetsError) {
    throw new Error('Gagal memeriksa ketersediaan aset di keranjang.');
  }

  const rawFeePercent = settings ? Number(settings.platform_fee_percent) : FALLBACK_PLATFORM_FEE_PERCENT;
  const feePercent =
    Number.isFinite(rawFeePercent) && rawFeePercent >= 0 && rawFeePercent <= 50
      ? rawFeePercent
      : FALLBACK_PLATFORM_FEE_PERCENT;
  const platformFeeRate = feePercent / 100;

  const assetById = new Map((liveAssets ?? []).map((asset) => [asset.id, asset]));
  if (assetById.size !== uniqueAssetIds.length) {
    throw new Error(
      'Sebagian aset di keranjang tidak lagi tersedia atau belum dipublikasikan. Silakan perbarui keranjang Anda.'
    );
  }

  const verifiedItems = uniqueAssetIds.map((assetId) => {
    const asset = assetById.get(assetId)!;

    if (asset.seller_id === verifiedBuyerId) {
      throw new Error(
        `Anda tidak dapat membeli aset milik studio Anda sendiri ("${asset.title}"). Hapus dari keranjang terlebih dahulu.`
      );
    }

    const rawPrice = Number(asset.price);
    if (!Number.isFinite(rawPrice) || rawPrice < 0) {
      throw new Error(`Harga aset "${asset.title}" tidak valid.`);
    }

    const price = roundCurrency(rawPrice);
    const fee = roundCurrency(price * platformFeeRate);
    const sellerNet = roundCurrency(price - fee);
    return {
      asset_id: asset.id,
      seller_id: asset.seller_id,
      price_at_purchase: price,
      platform_fee: fee,
      seller_net_amount: sellerNet,
    };
  });

  const totalAmount = roundCurrency(
    verifiedItems.reduce((sum, item) => sum + item.price_at_purchase, 0)
  );
  const platformFeeTotal = roundCurrency(
    verifiedItems.reduce((sum, item) => sum + item.platform_fee, 0)
  );
  const cleanPaymentMethod =
    paymentMethod.trim().slice(0, MAX_PAYMENT_METHOD_LENGTH) || 'QRIS Instan (Simulasi)';
  const orderCode = generateOrderCode();

  const { data: order, error: orderError } = await supabase
    .from('orders')
    .insert({
      order_code: orderCode,
      buyer_id: verifiedBuyerId,
      total_amount: totalAmount,
      platform_fee_total: platformFeeTotal,
      payment_method: cleanPaymentMethod,
      status: 'pending',
      paid_at: null,
      payment_gateway_ref: null,
    })
    .select()
    .single();

  if (orderError) {
    throw new Error('Gagal memproses pesanan. Silakan coba lagi.');
  }

  const orderItemsPayload = verifiedItems.map((item) => ({
    order_id: order.id,
    ...item,
  }));

  const { error: itemsError } = await supabase
    .from('order_items')
    .insert(orderItemsPayload);

  if (itemsError) {
    // Upaya pembersihan terbaik bila insert item pesanan gagal agar tidak meninggalkan order kosong
    await supabase
      .from('orders')
      .delete()
      .eq('id', order.id)
      .eq('buyer_id', verifiedBuyerId)
      .eq('status', 'pending');
    throw new Error('Gagal memproses item pesanan. Pastikan semua aset masih tersedia.');
  }

  return order;
}

export async function simulateOrderPayment(
  orderId: string,
  paymentMethod: string
): Promise<OrderRow> {
  const cleanOrderId = orderId.trim();
  if (!cleanOrderId) {
    throw new Error('Pesanan tidak valid.');
  }

  const cleanPaymentMethod =
    paymentMethod.trim().slice(0, MAX_PAYMENT_METHOD_LENGTH) || 'QRIS Simulasi';

  const { data, error } = await supabase.rpc('simulate_order_payment', {
    p_order_id: cleanOrderId,
    p_payment_method: cleanPaymentMethod,
  });

  if (error) {
    if (
      error.code === 'PGRST202' ||
      error.message.toLowerCase().includes('simulate_order_payment')
    ) {
      throw new Error('Layanan pembayaran simulasi sedang tidak tersedia.');
    }
    throw new Error('Gagal memproses pembayaran. Silakan coba lagi.');
  }

  return data;
}

export async function fetchBuyerOrders(buyerId: string) {
  const { data, error } = await supabase
    .from('orders')
    .select(`
      id, order_code, total_amount, status, payment_method, paid_at, created_at,
      order_items (
        id, asset_id, price_at_purchase, download_count, created_at,
        assets (
          id, title, slug, thumbnail_url, preview_images, file_path, file_size_bytes,
          blender_version, render_engine, poly_count, is_rigged, has_textures, license,
          categories ( id, name, slug ),
          profiles!assets_seller_id_fkey ( id, username, store_name )
        )
      )
    `)
    .eq('buyer_id', buyerId)
    .order('created_at', { ascending: false });

  if (error) throw new Error('Gagal memuat riwayat pesanan Anda.');
  return data;
}

export async function getAssetDownloadUrl(filePath: string): Promise<string> {
  const safePath = assertSafeStoragePath(filePath);
  const { data, error } = await supabase.storage
    .from('asset-files')
    .createSignedUrl(safePath, 60);

  if (error || !data) {
    throw new Error('Gagal menyiapkan tautan unduhan. Pastikan pesanan Anda sudah lunas.');
  }

  return data.signedUrl;
}

export async function downloadPurchasedAsset(
  orderItemId: string,
  filePath: string
): Promise<string> {
  const cleanOrderItemId = orderItemId.trim();
  if (!cleanOrderItemId) {
    throw new Error('Item pesanan tidak valid.');
  }

  const signedUrl = await getAssetDownloadUrl(filePath);

  const { error } = await supabase.rpc('increment_download_count', {
    p_order_item_id: cleanOrderItemId,
  });

  if (error) throw new Error('Gagal memproses unduhan aset.');
  return signedUrl;
}

export async function fetchSellerLedgers(sellerId: string): Promise<SellerLedgerRow[]> {
  const { data, error } = await supabase
    .from('seller_ledgers')
    .select('*')
    .eq('seller_id', sellerId)
    .order('created_at', { ascending: false });

  if (error) throw new Error('Gagal memuat riwayat pendapatan.');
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

  if (error) throw new Error('Gagal memuat riwayat pencairan dana.');
  return data;
}

export async function fetchSellerLedgerDetails(sellerId: string) {
  const { data, error } = await supabase
    .from('seller_ledgers')
    .select(`
      *,
      order_items ( id, asset_id, price_at_purchase )
    `)
    .eq('seller_id', sellerId)
    .order('created_at', { ascending: false });

  if (error) throw new Error('Gagal memuat detail buku besar.');
  return data;
}

export async function requestSellerPayout(
  input: CreatePayoutInput
): Promise<PayoutRequestRow> {
  const verifiedSellerId = await requireAuthenticatedUserId(input.sellerId);

  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Nominal pencairan harus lebih besar dari nol');
  }

  const bankName = input.bankName.trim();
  const accountNumber = input.accountNumber.trim();
  const accountHolder = input.accountHolder.trim();

  if (bankName.length < 2 || bankName.length > 80) {
    throw new Error('Nama bank atau e-wallet harus diisi (2-80 karakter).');
  }
  if (accountNumber.length < 4 || accountNumber.length > 40) {
    throw new Error('Nomor rekening atau tujuan transfer tidak valid (4-40 karakter).');
  }
  if (accountHolder.length < 2 || accountHolder.length > 100) {
    throw new Error('Nama pemilik rekening wajib diisi (2-100 karakter).');
  }

  const requestedAmount = roundCurrency(input.amount);
  const [balance, settings] = await Promise.all([
    getSellerBalanceSummary(verifiedSellerId),
    fetchPlatformSettings().catch(() => null),
  ]);

  const rawMinPayout = settings ? Number(settings.min_payout_amount) : FALLBACK_MIN_PAYOUT_AMOUNT;
  const minPayout =
    Number.isFinite(rawMinPayout) && rawMinPayout >= 0
      ? roundCurrency(rawMinPayout)
      : FALLBACK_MIN_PAYOUT_AMOUNT;

  if (requestedAmount < minPayout) {
    throw new Error(
      `Minimal pencairan dana adalah Rp ${minPayout.toLocaleString('id-ID', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      })}.`
    );
  }

  if (requestedAmount > balance.availableBalance) {
    throw new Error('Nominal pencairan melebihi saldo tersedia Anda saat ini.');
  }

  const { data, error } = await supabase
    .from('payout_requests')
    .insert({
      seller_id: verifiedSellerId,
      amount: requestedAmount,
      bank_name: bankName,
      account_number: accountNumber,
      account_holder: accountHolder,
      status: 'pending',
      processed_by: null,
      processed_at: null,
      admin_note: null,
    })
    .select()
    .single();

  if (error) {
    throw new Error('Gagal mengajukan pencairan dana. Silakan coba lagi.');
  }
  return data;
}

export function computeSellerBalanceSummary(
  ledgers: Pick<SellerLedgerRow, 'entry_type' | 'net_amount'>[],
  payouts: Pick<PayoutRequestRow, 'status' | 'amount'>[]
): SellerBalanceSummary {
  const totalEarnedNet = roundCurrency(
    ledgers
      .filter((entry) => entry.entry_type === 'sale' || entry.entry_type === 'sale_income')
      .reduce((sum, entry) => sum + Number(entry.net_amount), 0)
  );

  const totalWithdrawn = roundCurrency(
    payouts
      .filter((payout) => payout.status === 'transferred')
      .reduce((sum, payout) => sum + Number(payout.amount), 0)
  );

  const pendingPayoutAmount = roundCurrency(
    payouts
      .filter((payout) => payout.status === 'pending' || payout.status === 'approved')
      .reduce((sum, payout) => sum + Number(payout.amount), 0)
  );

  const currentLedgerBalance = roundCurrency(
    ledgers.reduce((sum, entry) => sum + Number(entry.net_amount), 0)
  );

  return {
    totalEarnedNet,
    totalWithdrawn,
    pendingPayoutAmount,
    availableBalance: Math.max(0, roundCurrency(currentLedgerBalance - pendingPayoutAmount)),
  };
}

export async function getSellerBalanceSummary(
  sellerId: string
): Promise<SellerBalanceSummary> {
  const [ledgers, payouts] = await Promise.all([
    fetchSellerLedgers(sellerId),
    fetchSellerPayoutRequests(sellerId),
  ]);

  return computeSellerBalanceSummary(ledgers, payouts);
}
