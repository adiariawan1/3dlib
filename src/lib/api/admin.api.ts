import { supabase } from '../supabase/client';
import type {
  AssetRow,
  PayoutRequestRow,
  PayoutStatus,
  PlatformTreasuryRow,
} from '../../types/database.types';

export interface ReviewAssetInput {
  assetId: string;
  adminId: string;
  decision: 'published' | 'rejected';
  rejectionReason?: string;
}

export interface ProcessPayoutInput {
  payoutId: string;
  adminId: string;
  status: Extract<PayoutStatus, 'approved' | 'transferred' | 'rejected'>;
  adminNote?: string;
}

export interface AdminTreasurySummary {
  currentBalance: number;
  totalFeeIncome: number;
  totalWithdrawn: number;
  totalGrossVolume: number;
  feeTransactionCount: number;
}

const MAX_REJECTION_REASON_LENGTH = 1000;
const MAX_ADMIN_NOTE_LENGTH = 500;
const ALLOWED_PAYOUT_DECISIONS: Extract<
  PayoutStatus,
  'approved' | 'transferred' | 'rejected'
>[] = ['approved', 'transferred', 'rejected'];

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

async function requireAdminUserId(expectedAdminId?: string): Promise<string> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error('Sesi masuk tidak valid. Silakan masuk sebagai admin.');
  }

  if (expectedAdminId !== undefined && expectedAdminId.trim() !== user.id) {
    throw new Error('Identitas admin tidak cocok dengan sesi aktif.');
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profileError || profile.role !== 'admin') {
    throw new Error('Aksi ini hanya diperbolehkan untuk admin.');
  }

  return user.id;
}

export async function fetchPendingAssets() {
  const { data, error } = await supabase
    .from('assets')
    .select(`
      *,
      categories ( id, name, slug ),
      profiles!assets_seller_id_fkey ( id, username, store_name )
    `)
    .eq('status', 'pending_review')
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error('Gagal memuat antrean moderasi aset.');
  }
  return data;
}

export async function reviewAsset(input: ReviewAssetInput): Promise<AssetRow> {
  const verifiedAdminId = await requireAdminUserId(input.adminId);
  const cleanAssetId = input.assetId.trim();

  if (!cleanAssetId) {
    throw new Error('Aset yang akan ditinjau tidak valid.');
  }

  if (input.decision !== 'published' && input.decision !== 'rejected') {
    throw new Error('Keputusan moderasi tidak valid.');
  }

  const trimmedReason = input.rejectionReason?.trim() ?? '';
  if (input.decision === 'rejected' && !trimmedReason) {
    throw new Error('Alasan penolakan wajib diisi saat menolak aset.');
  }

  const { data, error } = await supabase
    .from('assets')
    .update({
      status: input.decision,
      rejection_reason:
        input.decision === 'rejected'
          ? trimmedReason.slice(0, MAX_REJECTION_REASON_LENGTH)
          : null,
      reviewed_by: verifiedAdminId,
      updated_at: new Date().toISOString(),
    })
    .eq('id', cleanAssetId)
    .select()
    .single();

  if (error) {
    throw new Error('Gagal memperbarui status moderasi aset. Silakan coba lagi.');
  }
  return data;
}

export async function fetchAllPayoutRequests(statusFilter?: PayoutStatus) {
  let query = supabase
    .from('payout_requests')
    .select(`
      *,
      profiles!payout_requests_seller_id_fkey ( id, username, store_name, full_name )
    `)
    .order('created_at', { ascending: false });

  if (statusFilter) {
    query = query.eq('status', statusFilter);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error('Gagal memuat daftar pengajuan pencairan dana.');
  }
  return data;
}

export async function processPayoutRequest(
  input: ProcessPayoutInput
): Promise<PayoutRequestRow> {
  const verifiedAdminId = await requireAdminUserId(input.adminId);
  const cleanPayoutId = input.payoutId.trim();

  if (!cleanPayoutId) {
    throw new Error('Pengajuan pencairan tidak valid.');
  }

  if (!ALLOWED_PAYOUT_DECISIONS.includes(input.status)) {
    throw new Error('Status pemrosesan pencairan tidak valid.');
  }

  // Pastikan transisi status sah agar pencairan yang sudah selesai/ditolak tidak diproses ganda
  const { data: currentPayout, error: fetchError } = await supabase
    .from('payout_requests')
    .select('id, status')
    .eq('id', cleanPayoutId)
    .single();

  if (fetchError) {
    throw new Error('Pengajuan pencairan tidak ditemukan.');
  }

  if (currentPayout.status === 'transferred' || currentPayout.status === 'rejected') {
    throw new Error(
      'Pengajuan pencairan yang sudah ditransfer atau ditolak tidak dapat diubah kembali.'
    );
  }

  if (currentPayout.status === 'approved' && input.status === 'approved') {
    throw new Error('Pengajuan pencairan ini sudah berstatus disetujui.');
  }

  const cleanNote = input.adminNote?.trim().slice(0, MAX_ADMIN_NOTE_LENGTH) || null;

  const { data, error } = await supabase
    .from('payout_requests')
    .update({
      status: input.status,
      admin_note: cleanNote,
      processed_by: verifiedAdminId,
      processed_at: new Date().toISOString(),
    })
    .eq('id', cleanPayoutId)
    .select()
    .single();

  if (error) {
    throw new Error('Gagal memproses pengajuan pencairan dana. Silakan coba lagi.');
  }
  return data;
}

export async function fetchAdminTreasuryEntries() {
  const { data, error } = await supabase
    .from('platform_treasury')
    .select(`
      *,
      orders ( order_code )
    `)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error('Gagal memuat riwayat kas admin.');
  }
  return data;
}

export function computeAdminTreasurySummary(
  entries: Pick<PlatformTreasuryRow, 'entry_type' | 'gross_sale_amount' | 'amount'>[]
): AdminTreasurySummary {
  const feeEntries = entries.filter((entry) => entry.entry_type === 'platform_fee');

  const totalFeeIncome = roundCurrency(
    feeEntries.reduce((sum, entry) => sum + Number(entry.amount), 0)
  );

  const totalGrossVolume = roundCurrency(
    feeEntries.reduce((sum, entry) => sum + Number(entry.gross_sale_amount), 0)
  );

  const totalWithdrawn = roundCurrency(
    entries
      .filter((entry) => entry.entry_type === 'withdrawal')
      .reduce((sum, entry) => sum + Math.abs(Number(entry.amount)), 0)
  );

  const currentBalance = Math.max(
    0,
    roundCurrency(entries.reduce((sum, entry) => sum + Number(entry.amount), 0))
  );

  return {
    currentBalance,
    totalFeeIncome,
    totalWithdrawn,
    totalGrossVolume,
    feeTransactionCount: feeEntries.length,
  };
}

export async function withdrawAdminTreasury(
  amount: number,
  note?: string
): Promise<PlatformTreasuryRow> {
  await requireAdminUserId();

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Nominal penarikan kas harus lebih besar dari nol.');
  }

  const cleanAmount = roundCurrency(amount);
  if (cleanAmount <= 0) {
    throw new Error('Nominal penarikan kas harus lebih besar dari nol.');
  }

  const cleanNote = note?.trim().slice(0, MAX_ADMIN_NOTE_LENGTH) || undefined;
  const { data, error } = await supabase.rpc(
    'withdraw_admin_treasury',
    cleanNote ? { p_amount: cleanAmount, p_note: cleanNote } : { p_amount: cleanAmount }
  );

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes('melebihi saldo')) {
      throw new Error('Nominal penarikan melebihi saldo kas admin tersedia.');
    }
    if (error.code === 'PGRST202' || msg.includes('withdraw_admin_treasury')) {
      throw new Error('Layanan penarikan kas admin sedang tidak tersedia.');
    }
    throw new Error('Gagal mencatat penarikan kas admin. Silakan coba lagi.');
  }

  return data;
}
