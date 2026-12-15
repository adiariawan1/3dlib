import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  deleteUserAccount,
  processPayoutRequest,
  reviewAsset,
  setUserActiveStatus,
  updatePlatformSettings,
  withdrawAdminTreasury,
  type AdminTreasurySummary,
} from '../../lib/api/admin.api';
import {
  formatBytes,
  formatDate,
  formatDateTime,
  formatNumber,
  formatRupiah,
  getErrorMessage,
} from '../../lib/format';
import type {
  PayoutStatus,
  PlatformSettingsRow,
  PlatformTreasuryEntryType,
  ProfileRow,
  UserRole,
} from '../../types/database.types';
import {
  ASSET_STATUS_LABEL,
  ASSET_STATUS_STYLE,
  PAYOUT_STATUS_LABEL,
  PAYOUT_STATUS_STYLE,
} from '../component/constants';
import { EmptyState } from '../component/EmptyState';
import { GlassCard } from '../component/GlassCard';
import { SectionHeading } from '../component/SectionHeading';
import { StatCard } from '../component/StatCard';
import { useMarketplace } from '../component/marketplaceContext';
import {
  useAdminDashboard,
  type AdminPayoutRequest,
  type AdminPendingAsset,
  type AdminPublishedAsset,
  type AdminTreasuryEntry,
} from '../component/admin/useAdminDashboard';

type AdminTab = 'assets' | 'treasury' | 'payouts' | 'users' | 'settings' | 'categories';
type PayoutFilter = 'all' | PayoutStatus;
type UserFilter = 'all' | 'active' | 'banned' | 'buyer' | 'seller';

interface ActionFeedback {
  type: 'success' | 'error';
  text: string;
  publishedCategoryId?: number | null;
}

interface LightboxState {
  title: string;
  images: string[];
  index: number;
}

const PAYOUT_FILTER_OPTIONS: { id: PayoutFilter; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'pending', label: 'Menunggu' },
  { id: 'approved', label: 'Disetujui' },
  { id: 'transferred', label: 'Ditransfer' },
  { id: 'rejected', label: 'Ditolak' },
];

const USER_FILTER_OPTIONS: { id: UserFilter; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'active', label: 'Aktif' },
  { id: 'banned', label: 'Nonaktif / Banned' },
  { id: 'buyer', label: 'Pembeli' },
  { id: 'seller', label: 'Kreator' },
];

const USER_ROLE_LABEL: Record<UserRole, string> = {
  buyer: 'Pembeli',
  seller: 'Kreator',
  admin: 'Admin',
};

const USER_ROLE_STYLE: Record<UserRole, string> = {
  buyer: 'bg-sky-400/15 text-sky-300',
  seller: 'bg-lime-400/15 text-lime-300',
  admin: 'bg-amber-400/15 text-amber-300',
};

const TREASURY_ENTRY_LABEL: Record<PlatformTreasuryEntryType, string> = {
  platform_fee: 'Potongan Layanan',
  withdrawal: 'Penarikan Kas',
  adjustment: 'Penyesuaian',
};

const TREASURY_ENTRY_STYLE: Record<PlatformTreasuryEntryType, string> = {
  platform_fee: 'bg-lime-400/15 text-lime-300',
  withdrawal: 'bg-red-400/15 text-red-300',
  adjustment: 'bg-sky-400/15 text-sky-300',
};

const INPUT_CLASS =
  'w-full rounded-xl border border-white/12 bg-[#101612] px-3.5 py-2.5 text-xs text-white placeholder-neutral-500 outline-none transition focus:border-amber-400 disabled:opacity-50';

function parseDecimalAmount(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return Number.NaN;

  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : Number.NaN;
}

function formatSignedRupiah(amount: number): string {
  const numeric = Number(amount);
  const sign = numeric < 0 ? '-' : '+';
  return `${sign}${formatRupiah(Math.abs(numeric))}`;
}

function formatPercentValue(value: number): string {
  const num = Number(value);
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, '');
}

function formatBankDestination(entry: AdminTreasuryEntry): string | null {
  const parts = [entry.bank_name, entry.account_number, entry.account_holder]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(' • ') : null;
}

interface PendingAssetCardProps {
  asset: AdminPendingAsset;
  rejectionReason: string;
  onChangeReason: (value: string) => void;
  onPublish: () => void;
  onReject: () => void;
  onOpenLightbox: (images: string[], index: number) => void;
  isBusy: boolean;
}

function PendingAssetInspectionCard({
  asset,
  rejectionReason,
  onChangeReason,
  onPublish,
  onReject,
  onOpenLightbox,
  isBusy,
}: PendingAssetCardProps) {
  const galleryImages = useMemo(() => {
    const extras = (asset.preview_images ?? []).filter(
      (url) => url && url !== asset.thumbnail_url
    );
    return [asset.thumbnail_url, ...extras];
  }, [asset.thumbnail_url, asset.preview_images]);

  const [activeIndex, setActiveIndex] = useState(0);
  const safeIndex = activeIndex < galleryImages.length ? activeIndex : 0;
  const activeImageUrl = galleryImages[safeIndex] ?? asset.thumbnail_url;
  const sellerName =
    asset.profiles?.store_name ||
    (asset.profiles?.username ? `@${asset.profiles.username}` : 'Kreator');
  const categoryName = asset.categories?.name ?? 'Tanpa Kategori';

  return (
    <GlassCard className="rounded-3xl p-4 sm:p-6">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-5">
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#101612]">
            <img
              src={activeImageUrl}
              alt={`${asset.title} — ${safeIndex + 1}`}
              className="h-56 w-full object-cover sm:h-64"
            />
            <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
              {galleryImages.length > 1 && (
                <span className="rounded-full bg-[#101612]/90 px-2.5 py-1 text-[10px] font-medium text-neutral-200">
                  {safeIndex + 1}/{galleryImages.length}
                </span>
              )}
              <button
                type="button"
                onClick={() => onOpenLightbox(galleryImages, safeIndex)}
                className="rounded-full border border-white/20 bg-[#101612]/90 px-2.5 py-1 text-[10px] font-medium text-white transition hover:border-white/40"
              >
                Perbesar
              </button>
            </div>
          </div>

          {galleryImages.length > 1 && (
            <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
              {galleryImages.map((url, idx) => (
                <button
                  key={`${url}-${idx}`}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`Pratinjau ${idx + 1}`}
                  className={`h-13 w-13 shrink-0 overflow-hidden rounded-xl border transition ${
                    idx === safeIndex
                      ? 'border-amber-400 ring-1 ring-amber-400/40'
                      : 'border-white/10 opacity-65 hover:opacity-100'
                  }`}
                >
                  <img src={url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col justify-between lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-400">
                  <span className="font-medium text-lime-300">{categoryName}</span>
                  <span>•</span>
                  <span>{formatDateTime(asset.created_at)}</span>
                </div>
                <h3 className="mt-1 break-words text-lg font-bold text-white sm:text-xl">
                  {asset.title}
                </h3>
                <p className="mt-0.5 text-xs text-neutral-400">{sellerName}</p>
              </div>
              <p className="shrink-0 text-lg font-bold text-white">
                {formatRupiah(asset.price)}
              </p>
            </div>

            {asset.description?.trim() && (
              <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-neutral-300">
                {asset.description.trim()}
              </p>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-2xl border border-white/10 bg-black/25 p-3 text-xs sm:grid-cols-3">
              <div>
                <span className="block text-[10px] text-neutral-500">Blender</span>
                <span className="font-medium text-white">{asset.blender_version}</span>
              </div>
              <div>
                <span className="block text-[10px] text-neutral-500">Render</span>
                <span className="font-medium text-white">{asset.render_engine}</span>
              </div>
              <div>
                <span className="block text-[10px] text-neutral-500">Poligon</span>
                <span className="font-medium text-white">
                  {asset.poly_count !== null ? formatNumber(asset.poly_count) : '—'}
                </span>
              </div>
              <div>
                <span className="block text-[10px] text-neutral-500">Ukuran</span>
                <span className="font-medium text-white">{formatBytes(asset.file_size_bytes)}</span>
              </div>
              <div>
                <span className="block text-[10px] text-neutral-500">Lisensi</span>
                <span className="font-medium capitalize text-white">{asset.license}</span>
              </div>
              <div>
                <span className="block text-[10px] text-neutral-500">Fitur</span>
                <span className="font-medium text-white">
                  {[
                    asset.is_rigged ? 'Rigged' : null,
                    asset.has_textures ? 'PBR' : null,
                  ]
                    .filter(Boolean)
                    .join(' • ') || 'Standar'}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-2.5 border-t border-white/10 pt-4">
            <input
              type="text"
              value={rejectionReason}
              onChange={(e) => onChangeReason(e.target.value)}
              placeholder="Alasan penolakan (wajib jika menolak)..."
              aria-label={`Alasan penolakan untuk ${asset.title}`}
              className={INPUT_CLASS}
            />

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={isBusy}
                onClick={onPublish}
                className="flex-1 rounded-xl bg-lime-400 px-4 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-lime-300 disabled:opacity-60"
              >
                {isBusy ? 'Memproses...' : 'Publikasikan'}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={onReject}
                className="rounded-xl border border-red-400/35 px-4 py-2.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/15 disabled:opacity-60"
              >
                Tolak
              </button>
            </div>
          </div>
        </div>
      </div>
    </GlassCard>
  );
}

interface PayoutRequestCardProps {
  payout: AdminPayoutRequest;
  adminNote: string;
  onChangeNote: (value: string) => void;
  onProcess: (status: Extract<PayoutStatus, 'approved' | 'transferred' | 'rejected'>) => void;
  isBusy: boolean;
}

function PayoutRequestCard({
  payout,
  adminNote,
  onChangeNote,
  onProcess,
  isBusy,
}: PayoutRequestCardProps) {
  const sellerName =
    payout.profiles?.store_name ||
    payout.profiles?.full_name ||
    (payout.profiles?.username ? `@${payout.profiles.username}` : 'Kreator');
  const canProcess = payout.status === 'pending' || payout.status === 'approved';

  return (
    <GlassCard className="rounded-3xl p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${PAYOUT_STATUS_STYLE[payout.status]}`}
            >
              {PAYOUT_STATUS_LABEL[payout.status]}
            </span>
            <span className="text-sm font-semibold text-white">{sellerName}</span>
          </div>
          <p className="mt-1.5 text-xs text-neutral-300">
            {payout.bank_name} • <span className="font-mono">{payout.account_number}</span> •{' '}
            {payout.account_holder}
          </p>
          <p className="mt-1 text-[11px] text-neutral-500">
            {formatDateTime(payout.created_at)}
            {payout.processed_at ? ` • Diproses ${formatDateTime(payout.processed_at)}` : ''}
          </p>
        </div>

        <p className="shrink-0 text-lg font-bold text-white">{formatRupiah(payout.amount)}</p>
      </div>

      {payout.admin_note && (
        <p className="mt-3 rounded-xl bg-black/25 px-3 py-2 text-xs text-neutral-300">
          {payout.admin_note}
        </p>
      )}

      {canProcess && (
        <div className="mt-4 space-y-2.5 border-t border-white/10 pt-3.5">
          <input
            type="text"
            value={adminNote}
            onChange={(e) => onChangeNote(e.target.value)}
            placeholder="Catatan admin / referensi transfer..."
            aria-label={`Catatan pencairan ${sellerName}`}
            className={INPUT_CLASS}
          />

          <div className="flex flex-wrap items-center gap-2">
            {payout.status === 'pending' && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onProcess('approved')}
                className="rounded-xl border border-sky-400/35 bg-sky-400/10 px-3.5 py-2 text-xs font-semibold text-sky-200 transition hover:bg-sky-400/20 disabled:opacity-60"
              >
                Setujui
              </button>
            )}
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onProcess('transferred')}
              className="rounded-xl bg-lime-400 px-4 py-2 text-xs font-bold text-neutral-950 transition hover:bg-lime-300 disabled:opacity-60"
            >
              {isBusy ? 'Memproses...' : 'Tandai Ditransfer'}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onProcess('rejected')}
              className="rounded-xl border border-red-400/35 px-3.5 py-2 text-xs font-semibold text-red-300 transition hover:bg-red-500/15 disabled:opacity-60"
            >
              Tolak
            </button>
          </div>
        </div>
      )}
    </GlassCard>
  );
}

interface AdminTreasuryTabProps {
  entries: AdminTreasuryEntry[];
  summary: AdminTreasurySummary;
  feePercent: number;
  loading: boolean;
  treasuryError: string | null;
  onRefresh: () => void;
  onFeedback: (feedback: ActionFeedback) => void;
}

function AdminTreasuryTab({
  entries,
  summary,
  feePercent,
  loading,
  treasuryError,
  onRefresh,
  onFeedback,
}: AdminTreasuryTabProps) {
  const [amountInput, setAmountInput] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const feeLabel = formatPercentValue(feePercent);
  const canWithdraw = summary.currentBalance > 0;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const parsedAmount = parseDecimalAmount(amountInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      onFeedback({ type: 'error', text: 'Masukkan nominal penarikan kas yang valid.' });
      return;
    }
    if (parsedAmount > summary.currentBalance) {
      onFeedback({
        type: 'error',
        text: `Nominal melebihi saldo kas tersedia (${formatRupiah(summary.currentBalance)}).`,
      });
      return;
    }
    if (bankName.trim().length < 2) {
      onFeedback({ type: 'error', text: 'Isi nama bank atau e-wallet tujuan.' });
      return;
    }
    if (accountNumber.trim().length < 4) {
      onFeedback({ type: 'error', text: 'Isi nomor rekening atau akun tujuan yang valid.' });
      return;
    }
    if (accountHolder.trim().length < 2) {
      onFeedback({ type: 'error', text: 'Isi nama pemilik rekening tujuan.' });
      return;
    }

    setSubmitting(true);
    try {
      await withdrawAdminTreasury({
        amount: parsedAmount,
        bankName: bankName.trim(),
        accountNumber: accountNumber.trim(),
        accountHolder: accountHolder.trim(),
        note: note.trim() || undefined,
      });
      setAmountInput('');
      setNote('');
      onRefresh();
      onFeedback({
        type: 'success',
        text: `Penarikan kas ${formatRupiah(parsedAmount)} ke ${bankName.trim()} berhasil dicatat.`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal mencatat penarikan kas.'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {treasuryError && (
        <div className="rounded-2xl border border-red-400/35 bg-red-500/10 p-4 text-xs text-red-200">
          {treasuryError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Saldo Kas Tersedia"
          value={formatRupiah(summary.currentBalance)}
          hint={`Volume transaksi ${formatRupiah(summary.totalGrossVolume)}`}
          accent
          loading={loading}
        />
        <StatCard
          label={`Total Pemasukan Potongan (${feeLabel}%)`}
          value={formatRupiah(summary.totalFeeIncome)}
          hint={`${formatNumber(summary.feeTransactionCount)} transaksi lunas`}
          loading={loading}
        />
        <StatCard
          label="Total Penarikan Kas"
          value={formatRupiah(summary.totalWithdrawn)}
          loading={loading}
        />
      </div>

      <GlassCard className="rounded-3xl p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">Penarikan Saldo Potongan</h3>
          {canWithdraw && (
            <button
              type="button"
              onClick={() => setAmountInput(String(summary.currentBalance))}
              className="text-xs font-medium text-amber-300 transition hover:text-amber-200 hover:underline"
            >
              Tarik Semua ({formatRupiah(summary.currentBalance)})
            </button>
          )}
        </div>

        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12"
        >
          <div className="lg:col-span-3">
            <label htmlFor="treasury-amount" className="mb-1 block text-[11px] text-neutral-400">
              Nominal (IDR)
            </label>
            <input
              id="treasury-amount"
              type="text"
              inputMode="decimal"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value.replace(/[^\d.,\s]/g, ''))}
              placeholder="Contoh: 150000"
              disabled={submitting || !canWithdraw}
              className={INPUT_CLASS}
            />
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="treasury-bank" className="mb-1 block text-[11px] text-neutral-400">
              Nama Bank / E-Wallet
            </label>
            <input
              id="treasury-bank"
              type="text"
              required
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="BCA, Mandiri, BNI, GoPay"
              disabled={submitting || !canWithdraw}
              className={INPUT_CLASS}
            />
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="treasury-account" className="mb-1 block text-[11px] text-neutral-400">
              Nomor Rekening
            </label>
            <input
              id="treasury-account"
              type="text"
              required
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              placeholder="Nomor rekening tujuan"
              disabled={submitting || !canWithdraw}
              className={INPUT_CLASS}
            />
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="treasury-holder" className="mb-1 block text-[11px] text-neutral-400">
              Atas Nama
            </label>
            <input
              id="treasury-holder"
              type="text"
              required
              value={accountHolder}
              onChange={(e) => setAccountHolder(e.target.value)}
              placeholder="Nama pemilik rekening"
              disabled={submitting || !canWithdraw}
              className={INPUT_CLASS}
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-9">
            <label htmlFor="treasury-note" className="mb-1 block text-[11px] text-neutral-400">
              Catatan (opsional)
            </label>
            <input
              id="treasury-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Referensi transfer atau keterangan penarikan..."
              disabled={submitting || !canWithdraw}
              className={INPUT_CLASS}
            />
          </div>

          <div className="flex items-end sm:col-span-2 lg:col-span-3">
            <button
              type="submit"
              disabled={submitting || !canWithdraw}
              className="w-full rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Memproses...' : 'Tarik Saldo Kas'}
            </button>
          </div>
        </form>
      </GlassCard>

      <GlassCard className="rounded-3xl p-4 sm:p-6">
        <h3 className="text-sm font-bold text-white">
          Riwayat Mutasi Kas ({formatNumber(entries.length)})
        </h3>

        {loading ? (
          <div className="mt-4 h-40 animate-pulse rounded-2xl bg-white/5" />
        ) : entries.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              className="max-w-none border-dashed bg-black/20 p-6 shadow-none"
              title="Belum Ada Mutasi Kas"
              description={`Potongan layanan ${feeLabel}% dari setiap transaksi penjualan yang lunas akan tercatat otomatis di sini.`}
            />
          </div>
        ) : (
          <>
            <div className="mt-4 space-y-3 md:hidden">
              {entries.map((entry) => {
                const amountValue = Number(entry.amount);
                const grossValue = Number(entry.gross_sale_amount);
                const isPositive = amountValue >= 0;
                const destination = formatBankDestination(entry);
                return (
                  <div
                    key={entry.id}
                    className="rounded-2xl border border-white/10 bg-black/25 p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${TREASURY_ENTRY_STYLE[entry.entry_type]}`}
                      >
                        {TREASURY_ENTRY_LABEL[entry.entry_type]}
                      </span>
                      <span className="text-[11px] text-neutral-500">
                        {formatDateTime(entry.created_at)}
                      </span>
                    </div>
                    <p className="mt-2 break-words text-neutral-200">
                      {entry.description || TREASURY_ENTRY_LABEL[entry.entry_type]}
                    </p>
                    {entry.order_code && (
                      <p className="mt-1 font-mono text-[11px] text-neutral-400">
                        Pesanan: {entry.order_code}
                      </p>
                    )}
                    {destination && (
                      <p className="mt-1 break-words text-[11px] text-amber-200/90">
                        Tujuan: {destination}
                      </p>
                    )}
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                      <span className="text-[11px] text-neutral-400">
                        Transaksi: {grossValue > 0 ? formatRupiah(grossValue) : '—'}
                      </span>
                      <span
                        className={`font-bold ${isPositive ? 'text-lime-300' : 'text-red-300'}`}
                      >
                        {formatSignedRupiah(amountValue)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] font-semibold text-neutral-400">
                    <th className="py-3 pr-4">Tanggal</th>
                    <th className="py-3 pr-4">Jenis</th>
                    <th className="py-3 pr-4">Keterangan &amp; Tujuan</th>
                    <th className="py-3 pr-4 text-right">Nilai Transaksi</th>
                    <th className="py-3 text-right">Jumlah Kas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {entries.map((entry) => {
                    const amountValue = Number(entry.amount);
                    const grossValue = Number(entry.gross_sale_amount);
                    const isPositive = amountValue >= 0;
                    const destination = formatBankDestination(entry);
                    return (
                      <tr key={entry.id} className="hover:bg-white/[0.02]">
                        <td className="whitespace-nowrap py-3 pr-4 text-neutral-400">
                          {formatDateTime(entry.created_at)}
                        </td>
                        <td className="whitespace-nowrap py-3 pr-4">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${TREASURY_ENTRY_STYLE[entry.entry_type]}`}
                          >
                            {TREASURY_ENTRY_LABEL[entry.entry_type]}
                          </span>
                        </td>
                        <td className="max-w-md py-3 pr-4 text-neutral-200">
                          <p className="break-words">
                            {entry.description || TREASURY_ENTRY_LABEL[entry.entry_type]}
                          </p>
                          {entry.order_code && (
                            <p className="mt-0.5 font-mono text-[11px] text-neutral-500">
                              {entry.order_code}
                            </p>
                          )}
                          {destination && (
                            <p className="mt-0.5 break-words text-[11px] text-amber-200/85">
                              {destination}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap py-3 pr-4 text-right text-neutral-300">
                          {grossValue > 0 ? formatRupiah(grossValue) : '—'}
                        </td>
                        <td
                          className={`whitespace-nowrap py-3 text-right font-semibold ${
                            isPositive ? 'text-lime-300' : 'text-red-300'
                          }`}
                        >
                          {formatSignedRupiah(amountValue)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </GlassCard>
    </div>
  );
}

interface AdminUsersTabProps {
  users: ProfileRow[];
  currentAdminId: string;
  loading: boolean;
  usersError: string | null;
  onRefresh: () => void;
  onFeedback: (feedback: ActionFeedback) => void;
}

function AdminUsersTab({
  users,
  currentAdminId,
  loading,
  usersError,
  onRefresh,
  onFeedback,
}: AdminUsersTabProps) {
  const [filter, setFilter] = useState<UserFilter>('all');
  const [search, setSearch] = useState('');
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filterCounts = useMemo<Record<UserFilter, number>>(() => {
    const counts: Record<UserFilter, number> = {
      all: users.length,
      active: 0,
      banned: 0,
      buyer: 0,
      seller: 0,
    };
    for (const user of users) {
      if (user.is_active) counts.active += 1;
      else counts.banned += 1;
      if (user.role === 'buyer') counts.buyer += 1;
      if (user.role === 'seller') counts.seller += 1;
    }
    return counts;
  }, [users]);

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users.filter((user) => {
      if (filter === 'active' && !user.is_active) return false;
      if (filter === 'banned' && user.is_active) return false;
      if (filter === 'buyer' && user.role !== 'buyer') return false;
      if (filter === 'seller' && user.role !== 'seller') return false;
      if (query) {
        const haystack = [user.full_name, user.username, user.store_name]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [users, filter, search]);

  const handleToggleActive = async (user: ProfileRow) => {
    setBusyUserId(user.id);
    try {
      const nextActive = !user.is_active;
      await setUserActiveStatus(user.id, nextActive);
      setConfirmDeleteId(null);
      onRefresh();
      onFeedback({
        type: 'success',
        text: nextActive
          ? `Akun @${user.username} kembali diaktifkan.`
          : `Akun @${user.username} telah dinonaktifkan (banned).`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal memperbarui status akun pengguna.'),
      });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDeleteUser = async (user: ProfileRow) => {
    setBusyUserId(user.id);
    try {
      await deleteUserAccount(user.id);
      setConfirmDeleteId(null);
      onRefresh();
      onFeedback({
        type: 'success',
        text: `Akun @${user.username} berhasil dihapus secara permanen.`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal menghapus akun pengguna.'),
      });
    } finally {
      setBusyUserId(null);
    }
  };

  const renderUserActions = (user: ProfileRow) => {
    const isSelf = user.id === currentAdminId;
    const isAdminAccount = user.role === 'admin';
    const isProtected = isSelf || isAdminAccount;
    const isBusy = busyUserId === user.id;

    if (isProtected) {
      return (
        <span className="text-[11px] text-neutral-500">
          {isSelf ? 'Akun Anda' : 'Terlindungi'}
        </span>
      );
    }

    if (confirmDeleteId === user.id) {
      return (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-red-300">Yakin hapus permanen?</span>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleDeleteUser(user)}
            className="rounded-lg bg-red-500 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-red-400 disabled:opacity-60"
          >
            {isBusy ? 'Menghapus...' : 'Ya, Hapus'}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setConfirmDeleteId(null)}
            className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-neutral-300 transition hover:bg-white/10"
          >
            Batal
          </button>
        </div>
      );
    }

    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleToggleActive(user)}
          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-60 ${
            user.is_active
              ? 'border border-amber-400/35 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20'
              : 'bg-lime-400 text-neutral-950 hover:bg-lime-300'
          }`}
        >
          {isBusy ? 'Memproses...' : user.is_active ? 'Ban Akun' : 'Aktifkan'}
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => setConfirmDeleteId(user.id)}
          className="rounded-lg border border-red-400/35 px-2.5 py-1 text-[11px] font-semibold text-red-300 transition hover:bg-red-500/15 disabled:opacity-60"
        >
          Hapus Akun
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {usersError && (
        <div className="rounded-2xl border border-red-400/35 bg-red-500/10 p-4 text-xs text-red-200">
          {usersError}
        </div>
      )}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2">
          {USER_FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-medium transition ${
                filter === opt.id
                  ? 'border border-amber-400/50 bg-amber-400/15 text-amber-200'
                  : 'border border-white/10 bg-white/[0.03] text-neutral-400 hover:text-white'
              }`}
            >
              {opt.label} ({filterCounts[opt.id]})
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama, username, atau studio..."
          aria-label="Cari pengguna"
          className="w-full rounded-xl border border-white/12 bg-[#101612] px-3.5 py-2 text-xs text-white placeholder-neutral-500 outline-none transition focus:border-amber-400 lg:w-72"
        />
      </div>

      {loading ? (
        <GlassCard className="h-56 animate-pulse rounded-3xl p-6">
          <div className="h-full w-full" />
        </GlassCard>
      ) : filteredUsers.length === 0 ? (
        <EmptyState
          title="Pengguna Tidak Ditemukan"
          description="Tidak ada akun yang cocok dengan filter atau pencarian saat ini."
          action={
            filter !== 'all' || search.trim() !== '' ? (
              <button
                type="button"
                onClick={() => {
                  setFilter('all');
                  setSearch('');
                }}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs text-neutral-200 hover:bg-white/10"
              >
                Reset Filter
              </button>
            ) : undefined
          }
        />
      ) : (
        <GlassCard className="rounded-3xl p-4 sm:p-6">
          <div className="space-y-3 md:hidden">
            {filteredUsers.map((user) => (
              <div
                key={user.id}
                className="rounded-2xl border border-white/10 bg-black/25 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">
                      {user.full_name || user.store_name || `@${user.username}`}
                    </p>
                    <p className="truncate text-[11px] text-neutral-400">
                      @{user.username}
                      {user.store_name ? ` • ${user.store_name}` : ''}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                      user.is_active
                        ? 'bg-lime-400/15 text-lime-300'
                        : 'bg-red-400/15 text-red-300'
                    }`}
                  >
                    {user.is_active ? 'Aktif' : 'Nonaktif (Banned)'}
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                  <span
                    className={`rounded-full px-2 py-0.5 font-semibold ${USER_ROLE_STYLE[user.role]}`}
                  >
                    {USER_ROLE_LABEL[user.role]}
                  </span>
                  <span className="text-neutral-500">Bergabung {formatDate(user.created_at)}</span>
                </div>

                <div className="mt-3 border-t border-white/10 pt-2.5">
                  {renderUserActions(user)}
                </div>
              </div>
            ))}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[11px] font-semibold text-neutral-400">
                  <th className="py-3 pr-4">Pengguna</th>
                  <th className="py-3 pr-4">Peran</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Bergabung</th>
                  <th className="py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-white">
                        {user.full_name || user.store_name || `@${user.username}`}
                      </p>
                      <p className="text-[11px] text-neutral-400">
                        @{user.username}
                        {user.store_name ? ` • ${user.store_name}` : ''}
                      </p>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${USER_ROLE_STYLE[user.role]}`}
                      >
                        {USER_ROLE_LABEL[user.role]}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          user.is_active
                            ? 'bg-lime-400/15 text-lime-300'
                            : 'bg-red-400/15 text-red-300'
                        }`}
                      >
                        {user.is_active ? 'Aktif' : 'Nonaktif (Banned)'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-neutral-400">
                      {formatDate(user.created_at)}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex justify-end">{renderUserActions(user)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}
    </div>
  );
}

interface AdminSettingsTabProps {
  settings: PlatformSettingsRow;
  settingsError: string | null;
  onSaved: () => void;
  onFeedback: (feedback: ActionFeedback) => void;
}

function AdminSettingsTab({
  settings,
  settingsError,
  onSaved,
  onFeedback,
}: AdminSettingsTabProps) {
  const [feePercentInput, setFeePercentInput] = useState(
    formatPercentValue(settings.platform_fee_percent)
  );
  const [minPayoutInput, setMinPayoutInput] = useState(String(settings.min_payout_amount));
  const [requireReview, setRequireReview] = useState(settings.require_asset_review);
  const [regulationTitle, setRegulationTitle] = useState(settings.regulation_title);
  const [regulationContent, setRegulationContent] = useState(settings.regulation_content);
  const [saving, setSaving] = useState(false);

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const parsedFee = parseDecimalAmount(feePercentInput);
    if (!Number.isFinite(parsedFee) || parsedFee < 0 || parsedFee > 50) {
      onFeedback({
        type: 'error',
        text: 'Persentase potongan platform harus berada antara 0% hingga 50%.',
      });
      return;
    }

    const parsedMinPayout = parseDecimalAmount(minPayoutInput);
    if (!Number.isFinite(parsedMinPayout) || parsedMinPayout < 0) {
      onFeedback({
        type: 'error',
        text: 'Minimal penarikan kreator harus bernilai minimal Rp 0.',
      });
      return;
    }

    if (regulationTitle.trim().length < 3) {
      onFeedback({ type: 'error', text: 'Judul regulasi minimal 3 karakter.' });
      return;
    }

    if (regulationContent.trim().length < 10) {
      onFeedback({ type: 'error', text: 'Isi regulasi minimal 10 karakter.' });
      return;
    }

    setSaving(true);
    try {
      await updatePlatformSettings({
        platform_fee_percent: parsedFee,
        min_payout_amount: parsedMinPayout,
        require_asset_review: requireReview,
        regulation_title: regulationTitle.trim(),
        regulation_content: regulationContent.trim(),
      });
      onSaved();
      onFeedback({
        type: 'success',
        text: `Pengaturan disimpan. Tarif potongan aktif kini ${formatPercentValue(parsedFee)}%.`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal menyimpan pengaturan platform.'),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {settingsError && (
        <div className="rounded-2xl border border-red-400/35 bg-red-500/10 p-4 text-xs text-red-200">
          {settingsError}
        </div>
      )}

      <GlassCard className="rounded-3xl p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
          <h3 className="text-sm font-bold text-white">Pengaturan Potongan &amp; Regulasi</h3>
          {settings.updated_at && (
            <span className="text-[11px] text-neutral-500">
              Diperbarui {formatDateTime(settings.updated_at)}
            </span>
          )}
        </div>

        <form onSubmit={(event) => void handleSave(event)} className="mt-5 space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="settings-fee-percent"
                className="mb-1.5 block text-xs font-medium text-neutral-300"
              >
                Persentase Potongan Platform (%)
              </label>
              <input
                id="settings-fee-percent"
                type="text"
                inputMode="decimal"
                required
                value={feePercentInput}
                onChange={(e) => setFeePercentInput(e.target.value.replace(/[^\d.,\s]/g, ''))}
                placeholder="0 – 50"
                disabled={saving}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="settings-min-payout"
                className="mb-1.5 block text-xs font-medium text-neutral-300"
              >
                Minimal Penarikan Kreator (IDR)
              </label>
              <input
                id="settings-min-payout"
                type="text"
                inputMode="decimal"
                required
                value={minPayoutInput}
                onChange={(e) => setMinPayoutInput(e.target.value.replace(/[^\d.,\s]/g, ''))}
                placeholder="10000"
                disabled={saving}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/25 px-4 py-3">
            <span className="text-xs font-medium text-neutral-200">
              Wajib Moderasi Admin Sebelum Tayang
            </span>
            <input
              type="checkbox"
              checked={requireReview}
              onChange={(e) => setRequireReview(e.target.checked)}
              disabled={saving}
              className="h-4 w-4 accent-amber-400"
            />
          </label>

          <div>
            <label
              htmlFor="settings-reg-title"
              className="mb-1.5 block text-xs font-medium text-neutral-300"
            >
              Judul Regulasi
            </label>
            <input
              id="settings-reg-title"
              type="text"
              required
              value={regulationTitle}
              onChange={(e) => setRegulationTitle(e.target.value)}
              placeholder="Regulasi & Ketentuan 3DLib."
              disabled={saving}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="settings-reg-content"
              className="mb-1.5 block text-xs font-medium text-neutral-300"
            >
              Isi Regulasi Platform
            </label>
            <textarea
              id="settings-reg-content"
              required
              rows={6}
              value={regulationContent}
              onChange={(e) => setRegulationContent(e.target.value)}
              placeholder="Tuliskan ketentuan unggah aset, potongan layanan, dan tata tertib akun..."
              disabled={saving}
              className={`${INPUT_CLASS} resize-y leading-relaxed`}
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-amber-300 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>
      </GlassCard>
    </div>
  );
}

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const {
    profile,
    sessionReady,
    platformSettings: sharedPlatformSettings,
    openAuthModal,
    refreshCatalog,
    setSelectedCategoryId,
  } = useMarketplace();

  const isAdmin = profile?.role === 'admin';
  const admin = useAdminDashboard(isAdmin && profile ? profile.id : null);

  const [activeTab, setActiveTab] = useState<AdminTab>('assets');
  const [payoutFilter, setPayoutFilter] = useState<PayoutFilter>('all');
  const [showRecentlyReviewed, setShowRecentlyReviewed] = useState(false);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [payoutNotes, setPayoutNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const pendingAssets = useMemo(() => admin.data?.pendingAssets ?? [], [admin.data]);
  const publishedAssets = useMemo(() => admin.data?.publishedAssets ?? [], [admin.data]);
  const recentlyReviewedAssets = useMemo(
    () => admin.data?.recentlyReviewedAssets ?? [],
    [admin.data]
  );
  const payoutRequests = useMemo(() => admin.data?.payoutRequests ?? [], [admin.data]);
  const categories = useMemo(() => admin.data?.categories ?? [], [admin.data]);
  const users = admin.users;
  const treasuryEntries = admin.treasuryEntries;
  const treasurySummary = admin.treasurySummary;
  const effectiveSettings = admin.platformSettings ?? sharedPlatformSettings;
  const activeFeePercent = Number(effectiveSettings.platform_fee_percent);

  const publishedByCategory = useMemo(() => {
    const map = new Map<number | 'uncategorized', AdminPublishedAsset[]>();
    for (const asset of publishedAssets) {
      const key = asset.categories?.id ?? 'uncategorized';
      const existing = map.get(key);
      if (existing) {
        existing.push(asset);
      } else {
        map.set(key, [asset]);
      }
    }
    return map;
  }, [publishedAssets]);

  const pendingByCategory = useMemo(() => {
    const map = new Map<number, number>();
    for (const asset of pendingAssets) {
      const catId = asset.categories?.id ?? asset.category_id;
      if (typeof catId === 'number') {
        map.set(catId, (map.get(catId) ?? 0) + 1);
      }
    }
    return map;
  }, [pendingAssets]);

  const payoutCounts = useMemo(() => {
    const counts: Record<PayoutFilter, number> = {
      all: payoutRequests.length,
      pending: 0,
      approved: 0,
      transferred: 0,
      rejected: 0,
    };
    for (const item of payoutRequests) {
      counts[item.status] += 1;
    }
    return counts;
  }, [payoutRequests]);

  const filteredPayouts = useMemo(
    () =>
      payoutFilter === 'all'
        ? payoutRequests
        : payoutRequests.filter((item) => item.status === payoutFilter),
    [payoutRequests, payoutFilter]
  );

  const pendingPayoutTotal = useMemo(
    () =>
      payoutRequests
        .filter((item) => item.status === 'pending' || item.status === 'approved')
        .reduce((sum, item) => sum + Number(item.amount), 0),
    [payoutRequests]
  );

  const activeUsersCount = useMemo(
    () => users.filter((user) => user.is_active).length,
    [users]
  );
  const bannedUsersCount = users.length - activeUsersCount;
  const uncategorizedPublished = publishedByCategory.get('uncategorized') ?? [];

  if (!sessionReady) {
    return (
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
        <GlassCard className="h-64 animate-pulse rounded-[32px] p-8">
          <div className="h-full w-full" />
        </GlassCard>
      </section>
    );
  }

  if (!profile) {
    return (
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
        <EmptyState
          title="Masuk sebagai Admin"
          description="Halaman ini hanya tersedia untuk akun pengelola 3DLib."
          action={
            <>
              <button
                type="button"
                onClick={openAuthModal}
                className="rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-amber-300"
              >
                Masuk
              </button>
              <Link
                to="/"
                className="rounded-xl border border-white/15 px-5 py-2.5 text-xs text-neutral-300 transition hover:bg-white/10"
              >
                Katalog
              </Link>
            </>
          }
        />
      </section>
    );
  }

  if (profile.role === 'buyer') {
    return (
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
        <EmptyState
          title="Khusus Moderator Admin"
          description="Halaman ini khusus Moderator Admin. Sebagai Pembeli, akses koleksi Anda di Pustaka Saya."
          action={
            <>
              <Link
                to="/library"
                className="rounded-xl bg-sky-400 px-5 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-sky-300"
              >
                Pustaka Saya
              </Link>
              <Link
                to="/"
                className="rounded-xl border border-white/15 px-5 py-2.5 text-xs text-neutral-300 transition hover:bg-white/10"
              >
                Katalog
              </Link>
            </>
          }
        />
      </section>
    );
  }

  if (profile.role === 'seller') {
    return (
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
        <EmptyState
          title="Khusus Moderator Admin"
          description="Halaman ini khusus Moderator Admin. Kelola produk Anda melalui Studio Kreator."
          action={
            <>
              <Link
                to="/studio"
                className="rounded-xl bg-lime-400 px-5 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-lime-300"
              >
                Studio Kreator
              </Link>
              <Link
                to="/"
                className="rounded-xl border border-white/15 px-5 py-2.5 text-xs text-neutral-300 transition hover:bg-white/10"
              >
                Katalog
              </Link>
            </>
          }
        />
      </section>
    );
  }

  const handlePublishAsset = async (asset: AdminPendingAsset) => {
    setBusyId(asset.id);
    setFeedback(null);
    try {
      await reviewAsset({
        assetId: asset.id,
        adminId: profile.id,
        decision: 'published',
      });
      refreshCatalog();
      admin.refresh();
      const categoryName = asset.categories?.name ?? 'Katalog';
      setFeedback({
        type: 'success',
        text: `"${asset.title}" dipublikasikan ke kategori ${categoryName}.`,
        publishedCategoryId: asset.categories?.id ?? asset.category_id,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal memublikasikan aset.'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectAsset = async (asset: AdminPendingAsset) => {
    const reason = (rejectReasons[asset.id] ?? '').trim();
    if (!reason) {
      setFeedback({
        type: 'error',
        text: `Isi alasan penolakan untuk "${asset.title}".`,
      });
      return;
    }

    setBusyId(asset.id);
    setFeedback(null);
    try {
      await reviewAsset({
        assetId: asset.id,
        adminId: profile.id,
        decision: 'rejected',
        rejectionReason: reason,
      });
      setRejectReasons((prev) => {
        const next = { ...prev };
        delete next[asset.id];
        return next;
      });
      refreshCatalog();
      admin.refresh();
      setFeedback({
        type: 'success',
        text: `"${asset.title}" ditolak.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal menolak aset.'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleProcessPayout = async (
    payout: AdminPayoutRequest,
    status: Extract<PayoutStatus, 'approved' | 'transferred' | 'rejected'>
  ) => {
    const customNote = (payoutNotes[payout.id] ?? '').trim();
    const defaultNotes: Record<typeof status, string> = {
      approved: 'Disetujui untuk transfer.',
      transferred: 'Transfer selesai diproses.',
      rejected: 'Pengajuan pencairan ditolak.',
    };

    setBusyId(payout.id);
    setFeedback(null);
    try {
      await processPayoutRequest({
        payoutId: payout.id,
        adminId: profile.id,
        status,
        adminNote: customNote || defaultNotes[status],
      });
      setPayoutNotes((prev) => {
        const next = { ...prev };
        delete next[payout.id];
        return next;
      });
      admin.refresh();
      const statusMessages: Record<typeof status, string> = {
        approved: `Pencairan ${formatRupiah(payout.amount)} disetujui.`,
        transferred: `Pencairan ${formatRupiah(payout.amount)} ditandai ditransfer.`,
        rejected: `Pencairan ${formatRupiah(payout.amount)} ditolak.`,
      };
      setFeedback({ type: 'success', text: statusMessages[status] });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal memproses pencairan.'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenCategoryInStorefront = (categoryId: number | undefined) => {
    setSelectedCategoryId(categoryId);
    navigate('/#top-selling');
  };

  const tabButtonClass = (tab: AdminTab) =>
    `rounded-xl px-4 py-2 text-xs font-semibold transition ${
      activeTab === tab
        ? 'bg-amber-400 text-neutral-950'
        : 'bg-white/5 text-neutral-300 hover:bg-white/10 hover:text-white'
    }`;

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <SectionHeading title="Dasbor Admin" className="justify-start" />
          <div className="mt-2 flex items-center gap-2 text-xs text-neutral-400">
            <span
              className={`h-2 w-2 rounded-full ${
                admin.realtimeConnected ? 'bg-lime-400' : 'bg-amber-400'
              }`}
              aria-hidden
            />
            <span>@{profile.username}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            admin.refresh();
            refreshCatalog();
          }}
          className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-neutral-200 transition hover:border-amber-400/50 hover:text-amber-200"
        >
          Segarkan
        </button>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Saldo Kas Admin"
          value={formatRupiah(treasurySummary.currentBalance)}
          hint={`Potongan ${formatPercentValue(activeFeePercent)}% • ${formatNumber(treasurySummary.feeTransactionCount)} transaksi`}
          accent
          loading={admin.loading && !admin.data}
        />
        <StatCard
          label="Antrean Moderasi"
          value={formatNumber(pendingAssets.length)}
          loading={admin.loading && !admin.data}
        />
        <StatCard
          label="Pencairan Kreator"
          value={formatNumber(payoutCounts.pending)}
          hint={pendingPayoutTotal > 0 ? formatRupiah(pendingPayoutTotal) : undefined}
          loading={admin.loading && !admin.data}
        />
        <StatCard
          label="Pengguna Aktif"
          value={`${formatNumber(activeUsersCount)} / ${formatNumber(users.length)} akun`}
          hint={`${formatNumber(bannedUsersCount)} nonaktif`}
          loading={admin.loading && !admin.data}
        />
      </div>

      {admin.error && (
        <div className="mb-5 rounded-2xl border border-red-400/35 bg-red-500/10 p-4 text-xs text-red-200">
          {admin.error}
        </div>
      )}

      {feedback && (
        <div
          className={`mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
            feedback.type === 'success'
              ? 'border-lime-400/30 bg-lime-400/10 text-lime-200'
              : 'border-red-400/35 bg-red-500/10 text-red-200'
          }`}
        >
          <span>{feedback.text}</span>
          <div className="flex shrink-0 items-center gap-2">
            {typeof feedback.publishedCategoryId === 'number' && (
              <button
                type="button"
                onClick={() =>
                  handleOpenCategoryInStorefront(feedback.publishedCategoryId ?? undefined)
                }
                className="rounded-lg bg-lime-400 px-3 py-1 font-bold text-neutral-950 transition hover:bg-lime-300"
              >
                Lihat di Katalog
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Tutup notifikasi"
              className="rounded-lg px-2 py-1 text-neutral-300 hover:bg-white/10"
            >
              ×
            </button>
          </div>
        </div>
      )}

      <div className="mb-6 flex flex-wrap gap-2">
        <button type="button" onClick={() => setActiveTab('assets')} className={tabButtonClass('assets')}>
          Moderasi Aset ({pendingAssets.length})
        </button>
        <button type="button" onClick={() => setActiveTab('treasury')} className={tabButtonClass('treasury')}>
          Kas Admin
        </button>
        <button type="button" onClick={() => setActiveTab('payouts')} className={tabButtonClass('payouts')}>
          Pencairan Kreator ({payoutCounts.pending + payoutCounts.approved})
        </button>
        <button type="button" onClick={() => setActiveTab('users')} className={tabButtonClass('users')}>
          Pengguna ({users.length})
        </button>
        <button type="button" onClick={() => setActiveTab('settings')} className={tabButtonClass('settings')}>
          Potongan &amp; Regulasi
        </button>
        <button type="button" onClick={() => setActiveTab('categories')} className={tabButtonClass('categories')}>
          Kategori ({categories.length})
        </button>
      </div>

      {activeTab === 'assets' && (
        <div className="space-y-5">
          {admin.loading && !admin.data ? (
            <div className="space-y-4">
              {[1, 2].map((skeleton) => (
                <GlassCard key={skeleton} className="h-60 animate-pulse rounded-3xl p-6">
                  <div className="h-full w-full" />
                </GlassCard>
              ))}
            </div>
          ) : pendingAssets.length === 0 ? (
            <EmptyState
              title="Antrean Kosong"
              description="Belum ada aset 3D yang menunggu moderasi."
            />
          ) : (
            <div className="space-y-5">
              {pendingAssets.map((asset) => (
                <PendingAssetInspectionCard
                  key={asset.id}
                  asset={asset}
                  rejectionReason={rejectReasons[asset.id] ?? ''}
                  onChangeReason={(value) =>
                    setRejectReasons((prev) => ({ ...prev, [asset.id]: value }))
                  }
                  onPublish={() => void handlePublishAsset(asset)}
                  onReject={() => void handleRejectAsset(asset)}
                  onOpenLightbox={(images, index) =>
                    setLightbox({ title: asset.title, images, index })
                  }
                  isBusy={busyId === asset.id}
                />
              ))}
            </div>
          )}

          <GlassCard className="rounded-3xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-white">
                Riwayat Moderasi ({recentlyReviewedAssets.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowRecentlyReviewed((prev) => !prev)}
                className="rounded-xl border border-white/15 px-3 py-1.5 text-xs text-neutral-300 transition hover:bg-white/10 hover:text-white"
              >
                {showRecentlyReviewed ? 'Sembunyikan' : 'Tampilkan'}
              </button>
            </div>

            {showRecentlyReviewed && (
              <div className="mt-4 space-y-2 border-t border-white/10 pt-4">
                {recentlyReviewedAssets.length === 0 ? (
                  <p className="py-4 text-center text-xs text-neutral-500">
                    Belum ada riwayat moderasi.
                  </p>
                ) : (
                  recentlyReviewedAssets.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col gap-2.5 rounded-2xl bg-black/25 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <img
                          src={item.thumbnail_url}
                          alt={item.title}
                          className="h-11 w-11 shrink-0 rounded-xl object-cover"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate font-semibold text-white">{item.title}</p>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${ASSET_STATUS_STYLE[item.status]}`}
                            >
                              {ASSET_STATUS_LABEL[item.status]}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-neutral-400">
                            {item.categories?.name ?? 'Tanpa Kategori'} • {formatRupiah(item.price)}
                          </p>
                          {item.status === 'rejected' && item.rejection_reason && (
                            <p className="mt-0.5 text-[11px] text-red-300">
                              {item.rejection_reason}
                            </p>
                          )}
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] text-neutral-500">
                        {formatDateTime(item.updated_at)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {activeTab === 'treasury' && (
        <AdminTreasuryTab
          entries={treasuryEntries}
          summary={treasurySummary}
          feePercent={activeFeePercent}
          loading={admin.loading && !admin.data}
          treasuryError={admin.treasuryError}
          onRefresh={admin.refresh}
          onFeedback={setFeedback}
        />
      )}

      {activeTab === 'payouts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {PAYOUT_FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPayoutFilter(opt.id)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-medium transition ${
                  payoutFilter === opt.id
                    ? 'border border-amber-400/50 bg-amber-400/15 text-amber-200'
                    : 'border border-white/10 bg-white/[0.03] text-neutral-400 hover:text-white'
                }`}
              >
                {opt.label} ({payoutCounts[opt.id]})
              </button>
            ))}
          </div>

          {admin.loading && !admin.data ? (
            <div className="space-y-4">
              {[1, 2].map((skeleton) => (
                <GlassCard key={skeleton} className="h-36 animate-pulse rounded-3xl p-5">
                  <div className="h-full w-full" />
                </GlassCard>
              ))}
            </div>
          ) : filteredPayouts.length === 0 ? (
            <EmptyState
              title="Tidak Ada Pencairan"
              description="Belum ada pengajuan pencairan pada filter ini."
              action={
                payoutFilter !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => setPayoutFilter('all')}
                    className="rounded-xl border border-white/15 px-4 py-2 text-xs text-neutral-200 hover:bg-white/10"
                  >
                    Tampilkan Semua
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-4">
              {filteredPayouts.map((payout) => (
                <PayoutRequestCard
                  key={payout.id}
                  payout={payout}
                  adminNote={payoutNotes[payout.id] ?? ''}
                  onChangeNote={(value) =>
                    setPayoutNotes((prev) => ({ ...prev, [payout.id]: value }))
                  }
                  onProcess={(status) => void handleProcessPayout(payout, status)}
                  isBusy={busyId === payout.id}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'users' && (
        <AdminUsersTab
          users={users}
          currentAdminId={profile.id}
          loading={admin.loading && !admin.data}
          usersError={admin.usersError}
          onRefresh={admin.refresh}
          onFeedback={setFeedback}
        />
      )}

      {activeTab === 'settings' && (
        <AdminSettingsTab
          key={effectiveSettings.updated_at}
          settings={effectiveSettings}
          settingsError={admin.settingsError}
          onSaved={() => {
            admin.refresh();
            refreshCatalog();
          }}
          onFeedback={setFeedback}
        />
      )}

      {activeTab === 'categories' && (
        <div>
          {admin.loading && !admin.data ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((skeleton) => (
                <GlassCard key={skeleton} className="h-48 animate-pulse rounded-3xl p-5">
                  <div className="h-full w-full" />
                </GlassCard>
              ))}
            </div>
          ) : categories.length === 0 ? (
            <EmptyState
              title="Belum Ada Kategori"
              description="Belum ada kategori yang tersedia saat ini."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {categories.map((category) => {
                const liveAssets = publishedByCategory.get(category.id) ?? [];
                const queuedCount = pendingByCategory.get(category.id) ?? 0;

                return (
                  <GlassCard
                    key={category.id}
                    className="flex flex-col justify-between rounded-3xl p-5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-bold text-white">
                            {category.name}
                          </h3>
                          <p className="font-mono text-[11px] text-neutral-500">
                            /{category.slug}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            liveAssets.length > 0
                              ? 'bg-lime-400/15 text-lime-300'
                              : 'bg-white/5 text-neutral-400'
                          }`}
                        >
                          {formatNumber(liveAssets.length)} tayang
                        </span>
                      </div>

                      {queuedCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('assets')}
                          className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-300 hover:underline"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                          {queuedCount} menunggu moderasi
                        </button>
                      )}

                      <div className="mt-4 space-y-2">
                        {liveAssets.length === 0 ? (
                          <p className="py-3 text-xs text-neutral-500">Belum ada aset tayang.</p>
                        ) : (
                          liveAssets.slice(0, 3).map((asset) => (
                            <div
                              key={asset.id}
                              className="flex items-center gap-2.5 rounded-xl bg-black/25 p-2 text-xs"
                            >
                              <img
                                src={asset.thumbnail_url}
                                alt={asset.title}
                                className="h-9 w-9 shrink-0 rounded-lg object-cover"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-medium text-white">{asset.title}</p>
                                <p className="text-[10px] text-neutral-400">
                                  {formatRupiah(asset.price)}
                                </p>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenCategoryInStorefront(category.id)}
                      className="mt-4 w-full rounded-xl border border-white/12 py-2 text-xs font-medium text-neutral-300 transition hover:border-lime-400/40 hover:text-white"
                    >
                      Lihat di Katalog
                    </button>
                  </GlassCard>
                );
              })}

              {uncategorizedPublished.length > 0 && (
                <GlassCard className="flex flex-col justify-between rounded-3xl p-5">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-base font-bold text-white">Tanpa Kategori</h3>
                      <span className="rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                        {formatNumber(uncategorizedPublished.length)} tayang
                      </span>
                    </div>
                    <div className="mt-4 space-y-2">
                      {uncategorizedPublished.slice(0, 3).map((asset) => (
                        <div
                          key={asset.id}
                          className="flex items-center gap-2.5 rounded-xl bg-black/25 p-2 text-xs"
                        >
                          <img
                            src={asset.thumbnail_url}
                            alt={asset.title}
                            className="h-9 w-9 shrink-0 rounded-lg object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium text-white">{asset.title}</p>
                            <p className="text-[10px] text-neutral-400">
                              {formatRupiah(asset.price)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </GlassCard>
              )}
            </div>
          )}
        </div>
      )}

      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.title}
        >
          <div className="relative max-h-[90dvh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-white/12 bg-[#101612] p-4 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="truncate text-sm font-bold text-white">{lightbox.title}</h3>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Tutup pratinjau"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 text-sm text-neutral-300 hover:bg-white/10 hover:text-white"
              >
                ×
              </button>
            </div>

            <div className="overflow-hidden rounded-2xl border border-white/10 bg-black/40">
              <img
                src={lightbox.images[lightbox.index] ?? lightbox.images[0]}
                alt={`${lightbox.title} — ${lightbox.index + 1}`}
                className="max-h-[62dvh] w-full object-contain"
              />
            </div>

            {lightbox.images.length > 1 && (
              <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1">
                {lightbox.images.map((url, idx) => (
                  <button
                    key={`${url}-${idx}`}
                    type="button"
                    onClick={() => setLightbox((prev) => (prev ? { ...prev, index: idx } : null))}
                    className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl border transition ${
                      idx === lightbox.index
                        ? 'border-amber-400 ring-1 ring-amber-400/40'
                        : 'border-white/10 opacity-65 hover:opacity-100'
                    }`}
                  >
                    <img src={url} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
