import { supabase } from '../supabase/client';
import type {
  AssetRow,
  Database,
  PayoutRequestRow,
  PayoutStatus,
  PlatformSettingsRow,
  PlatformTreasuryRow,
  ProfileRow,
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

export interface WithdrawAdminTreasuryInput {
  amount: number;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  note?: string;
}

export interface UpdatePlatformSettingsInput {
  platform_fee_percent?: number;
  min_payout_amount?: number;
  require_asset_review?: boolean;
  regulation_title?: string;
  regulation_content?: string;
}

type PlatformSettingsUpdatePayload = Database['public']['Tables']['platform_settings']['Update'];

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettingsRow = {
  id: 1,
  platform_fee_percent: 10,
  min_payout_amount: 10000,
  require_asset_review: true,
  regulation_title: 'Regulasi & Ketentuan 3DLib.',
  regulation_content:
    '1. Seluruh aset 3D yang diunggah wajib merupakan karya asli kreator dan bebas pelanggaran hak cipta.\n2. Potongan layanan platform dikenakan otomatis pada setiap transaksi penjualan yang lunas sesuai persentase aktif.\n3. Akun yang melanggar ketentuan dapat dinonaktifkan atau dihapus oleh pengelola.',
  updated_by: null,
  updated_at: '',
};

const MAX_REJECTION_REASON_LENGTH = 1000;
const MAX_ADMIN_NOTE_LENGTH = 500;
const MAX_REGULATION_TITLE_LENGTH = 120;
const MAX_REGULATION_CONTENT_LENGTH = 8000;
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
    .select('role, is_active')
    .eq('id', user.id)
    .single();

  if (profileError || profile.role !== 'admin' || profile.is_active === false) {
    throw new Error('Aksi ini hanya diperbolehkan untuk admin aktif.');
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

function formatPayoutProcessError(error: { message?: string; code?: string }): string {
  const msg = (error.message ?? '').toLowerCase();

  if (msg.includes('sudah ditransfer') || msg.includes('tidak dapat diubah')) {
    return 'Pengajuan pencairan yang sudah ditransfer atau ditolak tidak dapat diubah kembali.';
  }
  if (msg.includes('hanya moderator admin') || msg.includes('hanya admin')) {
    return 'Aksi ini hanya diperbolehkan untuk admin aktif.';
  }
  if (msg.includes('invalid input value for enum')) {
    return 'Pembaruan status pencairan belum sinkron di server. Silakan hubungi pengelola.';
  }
  if (msg.includes('row-level security') || msg.includes('permission denied')) {
    return 'Akun Anda tidak memiliki izin untuk memproses pencairan ini.';
  }
  return 'Gagal memproses pengajuan pencairan dana. Silakan coba lagi.';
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
    console.error('[admin.processPayoutRequest]', fetchError);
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
    console.error('[admin.processPayoutRequest]', error);
    throw new Error(formatPayoutProcessError(error));
  }
  return data;
}

export async function fetchAdminTreasuryEntries(): Promise<PlatformTreasuryRow[]> {
  const { data, error } = await supabase
    .from('platform_treasury')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error('Gagal memuat riwayat kas admin.');
  }

  const rows = data ?? [];
  const missingOrderIds = Array.from(
    new Set(
      rows
        .filter((row) => !row.order_code && typeof row.order_id === 'string')
        .map((row) => row.order_id as string)
    )
  );

  if (missingOrderIds.length === 0) {
    return rows;
  }

  const { data: ordersData } = await supabase
    .from('orders')
    .select('id, order_code')
    .in('id', missingOrderIds);

  if (!ordersData || ordersData.length === 0) {
    return rows;
  }

  const codeById = new Map(ordersData.map((order) => [order.id, order.order_code]));
  return rows.map((row) => ({
    ...row,
    order_code: row.order_code ?? (row.order_id ? (codeById.get(row.order_id) ?? null) : null),
  }));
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
  input: WithdrawAdminTreasuryInput
): Promise<PlatformTreasuryRow> {
  await requireAdminUserId();

  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Nominal penarikan kas harus lebih besar dari nol.');
  }

  const cleanAmount = roundCurrency(input.amount);
  if (cleanAmount <= 0) {
    throw new Error('Nominal penarikan kas harus lebih besar dari nol.');
  }

  const bankName = input.bankName.trim();
  const accountNumber = input.accountNumber.trim();
  const accountHolder = input.accountHolder.trim();

  if (bankName.length < 2 || bankName.length > 80) {
    throw new Error('Nama bank atau e-wallet wajib diisi (2–80 karakter).');
  }
  if (accountNumber.length < 4 || accountNumber.length > 40) {
    throw new Error('Nomor rekening atau akun tujuan wajib diisi (4–40 karakter).');
  }
  if (accountHolder.length < 2 || accountHolder.length > 100) {
    throw new Error('Nama pemilik rekening wajib diisi (2–100 karakter).');
  }

  const cleanNote = input.note?.trim().slice(0, MAX_ADMIN_NOTE_LENGTH) || undefined;

  const { data, error } = await supabase.rpc('withdraw_admin_treasury', {
    p_amount: cleanAmount,
    p_bank_name: bankName,
    p_account_number: accountNumber,
    p_account_holder: accountHolder,
    ...(cleanNote ? { p_note: cleanNote } : {}),
  });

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

export async function fetchPlatformSettings(): Promise<PlatformSettingsRow> {
  const { data, error } = await supabase
    .from('platform_settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle();

  if (error || !data) {
    return DEFAULT_PLATFORM_SETTINGS;
  }

  return {
    ...data,
    platform_fee_percent: Number(data.platform_fee_percent),
    min_payout_amount: Number(data.min_payout_amount),
  };
}

export async function updatePlatformSettings(
  updates: UpdatePlatformSettingsInput
): Promise<PlatformSettingsRow> {
  const verifiedAdminId = await requireAdminUserId();
  const payload: PlatformSettingsUpdatePayload = {
    updated_by: verifiedAdminId,
    updated_at: new Date().toISOString(),
  };

  if (updates.platform_fee_percent !== undefined) {
    if (
      !Number.isFinite(updates.platform_fee_percent) ||
      updates.platform_fee_percent < 0 ||
      updates.platform_fee_percent > 50
    ) {
      throw new Error('Persentase potongan platform harus berada di antara 0% hingga 50%.');
    }
    payload.platform_fee_percent = roundCurrency(updates.platform_fee_percent);
  }

  if (updates.min_payout_amount !== undefined) {
    if (!Number.isFinite(updates.min_payout_amount) || updates.min_payout_amount < 0) {
      throw new Error('Minimal penarikan kreator harus bernilai minimal 0.');
    }
    payload.min_payout_amount = roundCurrency(updates.min_payout_amount);
  }

  if (updates.require_asset_review !== undefined) {
    payload.require_asset_review = Boolean(updates.require_asset_review);
  }

  if (updates.regulation_title !== undefined) {
    const cleanTitle = updates.regulation_title.trim();
    if (cleanTitle.length < 3 || cleanTitle.length > MAX_REGULATION_TITLE_LENGTH) {
      throw new Error(
        `Judul regulasi harus terdiri dari 3 hingga ${MAX_REGULATION_TITLE_LENGTH} karakter.`
      );
    }
    payload.regulation_title = cleanTitle;
  }

  if (updates.regulation_content !== undefined) {
    const cleanContent = updates.regulation_content.trim();
    if (cleanContent.length < 10 || cleanContent.length > MAX_REGULATION_CONTENT_LENGTH) {
      throw new Error(
        `Isi regulasi harus terdiri dari 10 hingga ${MAX_REGULATION_CONTENT_LENGTH} karakter.`
      );
    }
    payload.regulation_content = cleanContent;
  }

  const { data, error } = await supabase
    .from('platform_settings')
    .update(payload)
    .eq('id', 1)
    .select()
    .single();

  if (error) {
    throw new Error('Gagal menyimpan pengaturan platform. Silakan coba lagi.');
  }

  return {
    ...data,
    platform_fee_percent: Number(data.platform_fee_percent),
    min_payout_amount: Number(data.min_payout_amount),
  };
}

export async function fetchAllUsers(): Promise<ProfileRow[]> {
  await requireAdminUserId();

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error('Gagal memuat daftar pengguna.');
  }
  return data;
}

export async function setUserActiveStatus(
  userId: string,
  isActive: boolean
): Promise<ProfileRow> {
  const adminId = await requireAdminUserId();
  const cleanUserId = userId.trim();

  if (!cleanUserId) {
    throw new Error('Akun pengguna tidak valid.');
  }
  if (cleanUserId === adminId) {
    throw new Error('Anda tidak dapat menonaktifkan akun Anda sendiri.');
  }

  const { data, error } = await supabase.rpc('admin_set_user_active', {
    p_user_id: cleanUserId,
    p_is_active: Boolean(isActive),
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes('admin') && (msg.includes('sendiri') || msg.includes('lain'))) {
      throw new Error('Akun pengelola tidak dapat dinonaktifkan.');
    }
    if (error.code === 'PGRST202' || msg.includes('admin_set_user_active')) {
      throw new Error('Layanan pengelolaan status akun sedang tidak tersedia.');
    }
    throw new Error('Gagal memperbarui status akun pengguna. Silakan coba lagi.');
  }

  return data;
}

export async function deleteUserAccount(userId: string): Promise<void> {
  const adminId = await requireAdminUserId();
  const cleanUserId = userId.trim();

  if (!cleanUserId) {
    throw new Error('Akun pengguna tidak valid.');
  }
  if (cleanUserId === adminId) {
    throw new Error('Anda tidak dapat menghapus akun Anda sendiri.');
  }

  const { error } = await supabase.rpc('admin_delete_user', {
    p_user_id: cleanUserId,
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes('admin') && (msg.includes('sendiri') || msg.includes('lain'))) {
      throw new Error('Akun pengelola tidak dapat dihapus.');
    }
    if (error.code === 'PGRST202' || msg.includes('admin_delete_user')) {
      throw new Error('Layanan penghapusan akun sedang tidak tersedia.');
    }
    throw new Error('Gagal menghapus akun pengguna. Silakan coba lagi.');
  }
}
