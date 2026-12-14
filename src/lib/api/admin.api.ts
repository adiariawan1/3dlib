import { supabase } from '../supabase/client';
import type {
  AssetRow,
  PayoutRequestRow,
  PayoutStatus,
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

const MAX_REJECTION_REASON_LENGTH = 1000;
const MAX_ADMIN_NOTE_LENGTH = 500;
const ALLOWED_PAYOUT_DECISIONS: Extract<
  PayoutStatus,
  'approved' | 'transferred' | 'rejected'
>[] = ['approved', 'transferred', 'rejected'];

async function requireAdminUserId(expectedAdminId: string): Promise<string> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error('Sesi autentikasi tidak valid. Silakan masuk sebagai admin.');
  }

  if (expectedAdminId.trim() !== user.id) {
    throw new Error('Identitas admin tidak cocok dengan sesi aktif.');
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profileError || profile.role !== 'admin') {
    throw new Error('Aksi ini hanya diperbolehkan untuk Moderator Admin.');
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

  if (error) throw error;
  return data;
}

export async function reviewAsset(input: ReviewAssetInput): Promise<AssetRow> {
  const verifiedAdminId = await requireAdminUserId(input.adminId);
  const cleanAssetId = input.assetId.trim();

  if (!cleanAssetId) {
    throw new Error('ID aset yang akan ditinjau tidak valid.');
  }

  if (input.decision !== 'published' && input.decision !== 'rejected') {
    throw new Error('Keputusan moderasi hanya boleh "published" atau "rejected".');
  }

  const trimmedReason = input.rejectionReason?.trim() ?? '';
  if (input.decision === 'rejected' && !trimmedReason) {
    throw new Error('Alasan penolakan wajib diisi saat menolak aset');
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

  if (error) throw error;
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
  if (error) throw error;
  return data;
}

export async function processPayoutRequest(
  input: ProcessPayoutInput
): Promise<PayoutRequestRow> {
  const verifiedAdminId = await requireAdminUserId(input.adminId);
  const cleanPayoutId = input.payoutId.trim();

  if (!cleanPayoutId) {
    throw new Error('ID pengajuan pencairan tidak valid.');
  }

  if (!ALLOWED_PAYOUT_DECISIONS.includes(input.status)) {
    throw new Error('Status pencairan hanya boleh approved, transferred, atau rejected.');
  }

  // Pastikan transisi status sah agar pencairan yang sudah selesai/ditolak tidak diproses ganda
  const { data: currentPayout, error: fetchError } = await supabase
    .from('payout_requests')
    .select('id, status')
    .eq('id', cleanPayoutId)
    .single();

  if (fetchError) throw fetchError;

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

  if (error) throw error;
  return data;
}
