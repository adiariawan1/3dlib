import { supabase } from '../supabase/client';
import type {
  AssetRow,
  PayoutRequestRow,
  PayoutStatus,
} from '../../types/database.types';

export interface ReviewAssetInput {
  assetId: string;
  adminId: string;
  decision: 'approved' | 'rejected';
  rejectionReason?: string;
}

export interface ProcessPayoutInput {
  payoutId: string;
  adminId: string;
  status: Extract<PayoutStatus, 'approved' | 'paid' | 'rejected'>;
  adminNote?: string;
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
  if (input.decision === 'rejected' && !input.rejectionReason?.trim()) {
    throw new Error('Alasan penolakan wajib diisi saat menolak aset');
  }

  const { data, error } = await supabase
    .from('assets')
    .update({
      status: input.decision,
      rejection_reason: input.decision === 'rejected' ? input.rejectionReason!.trim() : null,
      reviewed_by: input.adminId,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.assetId)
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
  const { data, error } = await supabase
    .from('payout_requests')
    .update({
      status: input.status,
      admin_note: input.adminNote ?? null,
      processed_by: input.adminId,
      processed_at: new Date().toISOString(),
    })
    .eq('id', input.payoutId)
    .select()
    .single();

  if (error) throw error;
  return data;
}