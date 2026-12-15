import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  processPayoutRequest,
  reviewAsset,
  withdrawAdminTreasury,
} from '../../lib/api/admin.api';
import {
  formatBytes,
  formatDateTime,
  formatNumber,
  formatRupiah,
  getErrorMessage,
} from '../../lib/format';
import type {
  PayoutStatus,
  PlatformTreasuryEntryType,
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
} from '../component/admin/useAdminDashboard';

type AdminTab = 'assets' | 'payouts' | 'categories' | 'treasury';
type PayoutFilter = 'all' | PayoutStatus;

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

const TREASURY_ENTRY_LABEL: Record<PlatformTreasuryEntryType, string> = {
  platform_fee: 'Potongan 10%',
  withdrawal: 'Penarikan Kas',
  adjustment: 'Penyesuaian',
};

const TREASURY_ENTRY_STYLE: Record<PlatformTreasuryEntryType, string> = {
  platform_fee: 'bg-lime-400/15 text-lime-300',
  withdrawal: 'bg-red-400/15 text-red-300',
  adjustment: 'bg-sky-400/15 text-sky-300',
};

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
              className="w-full rounded-xl border border-white/12 bg-[#101612] px-3.5 py-2 text-xs text-white placeholder-neutral-500 outline-none transition focus:border-amber-400"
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
            className="w-full rounded-xl border border-white/12 bg-[#101612] px-3.5 py-2 text-xs text-white placeholder-neutral-500 outline-none transition focus:border-amber-400"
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

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const {
    profile,
    sessionReady,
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
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawNote, setWithdrawNote] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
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
  const treasuryEntries = admin.treasuryEntries;
  const treasurySummary = admin.treasurySummary;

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
          description="Halaman moderasi hanya tersedia untuk akun admin 3DLib."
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
        text: getErrorMessage(err, 'Gagal memublikasikan aset'),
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
        text: getErrorMessage(err, 'Gagal menolak aset'),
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
        text: getErrorMessage(err, 'Gagal memproses pencairan'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleWithdrawTreasury = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);

    const parsedAmount = parseDecimalAmount(withdrawAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFeedback({
        type: 'error',
        text: 'Masukkan nominal penarikan kas yang valid.',
      });
      return;
    }

    if (parsedAmount > treasurySummary.currentBalance) {
      setFeedback({
        type: 'error',
        text: `Nominal melebihi saldo kas tersedia (${formatRupiah(treasurySummary.currentBalance)}).`,
      });
      return;
    }

    setWithdrawing(true);
    try {
      await withdrawAdminTreasury(parsedAmount, withdrawNote.trim() || undefined);
      setWithdrawAmount('');
      setWithdrawNote('');
      admin.refresh();
      setFeedback({
        type: 'success',
        text: `Penarikan kas sebesar ${formatRupiah(parsedAmount)} berhasil dicatat.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal mencatat penarikan kas'),
      });
    } finally {
      setWithdrawing(false);
    }
  };

  const handleOpenCategoryInStorefront = (categoryId: number | undefined) => {
    setSelectedCategoryId(categoryId);
    navigate('/#top-selling');
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <SectionHeading title="Moderasi Admin" className="justify-start" />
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
          hint={`${formatNumber(treasurySummary.feeTransactionCount)} transaksi potongan 10%`}
          accent
          loading={admin.loading && !admin.data}
        />
        <StatCard
          label="Antrean Moderasi"
          value={formatNumber(pendingAssets.length)}
          loading={admin.loading && !admin.data}
        />
        <StatCard
          label="Aset Aktif"
          value={formatNumber(publishedAssets.length)}
          loading={admin.loading && !admin.data}
        />
        <StatCard
          label="Pencairan Pending"
          value={formatNumber(payoutCounts.pending)}
          hint={pendingPayoutTotal > 0 ? formatRupiah(pendingPayoutTotal) : undefined}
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
        <button
          type="button"
          onClick={() => setActiveTab('assets')}
          className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'assets'
              ? 'bg-amber-400 text-neutral-950'
              : 'bg-white/5 text-neutral-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          Moderasi Aset ({pendingAssets.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('payouts')}
          className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'payouts'
              ? 'bg-amber-400 text-neutral-950'
              : 'bg-white/5 text-neutral-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          Pencairan Dana ({payoutCounts.pending + payoutCounts.approved})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('categories')}
          className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'categories'
              ? 'bg-amber-400 text-neutral-950'
              : 'bg-white/5 text-neutral-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          Kategori &amp; Katalog ({categories.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('treasury')}
          className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'treasury'
              ? 'bg-amber-400 text-neutral-950'
              : 'bg-white/5 text-neutral-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          Kas Admin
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

      {activeTab === 'treasury' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard
              label="Saldo Kas Tersedia"
              value={formatRupiah(treasurySummary.currentBalance)}
              hint={`Volume transaksi lunas ${formatRupiah(treasurySummary.totalGrossVolume)}`}
              accent
              loading={admin.loading && !admin.data}
            />
            <StatCard
              label="Total Pemasukan Potongan (10%)"
              value={formatRupiah(treasurySummary.totalFeeIncome)}
              hint={`${formatNumber(treasurySummary.feeTransactionCount)} transaksi`}
              loading={admin.loading && !admin.data}
            />
            <StatCard
              label="Total Penarikan Kas"
              value={formatRupiah(treasurySummary.totalWithdrawn)}
              loading={admin.loading && !admin.data}
            />
          </div>

          <GlassCard className="rounded-3xl p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">Catat Penarikan Kas</h3>
              {treasurySummary.currentBalance > 0 && (
                <button
                  type="button"
                  onClick={() => setWithdrawAmount(String(treasurySummary.currentBalance))}
                  className="text-xs font-medium text-amber-300 transition hover:text-amber-200 hover:underline"
                >
                  Tarik Semua ({formatRupiah(treasurySummary.currentBalance)})
                </button>
              )}
            </div>

            <form
              onSubmit={(event) => void handleWithdrawTreasury(event)}
              className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12"
            >
              <div className="md:col-span-4">
                <input
                  type="text"
                  inputMode="decimal"
                  value={withdrawAmount}
                  onChange={(e) =>
                    setWithdrawAmount(e.target.value.replace(/[^\d.,\s]/g, ''))
                  }
                  placeholder="Nominal penarikan (Rp)"
                  aria-label="Nominal penarikan kas"
                  disabled={withdrawing || treasurySummary.currentBalance <= 0}
                  className="w-full rounded-xl border border-white/12 bg-[#101612] px-3.5 py-2.5 text-xs text-white placeholder-neutral-500 outline-none transition focus:border-amber-400 disabled:opacity-50"
                />
              </div>
              <div className="md:col-span-5">
                <input
                  type="text"
                  value={withdrawNote}
                  onChange={(e) => setWithdrawNote(e.target.value)}
                  placeholder="Catatan penarikan (opsional)..."
                  aria-label="Catatan penarikan kas"
                  disabled={withdrawing || treasurySummary.currentBalance <= 0}
                  className="w-full rounded-xl border border-white/12 bg-[#101612] px-3.5 py-2.5 text-xs text-white placeholder-neutral-500 outline-none transition focus:border-amber-400 disabled:opacity-50"
                />
              </div>
              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={withdrawing || treasurySummary.currentBalance <= 0}
                  className="w-full rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {withdrawing ? 'Mencatat...' : 'Catat Penarikan'}
                </button>
              </div>
            </form>
          </GlassCard>

          <GlassCard className="rounded-3xl p-4 sm:p-6">
            <h3 className="text-sm font-bold text-white">
              Riwayat Kas Admin ({formatNumber(treasuryEntries.length)})
            </h3>

            {admin.loading && !admin.data ? (
              <div className="mt-4 h-40 animate-pulse rounded-2xl bg-white/5" />
            ) : treasuryEntries.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  className="max-w-none border-dashed bg-black/20 p-6 shadow-none"
                  title="Belum Ada Mutasi Kas"
                  description="Potongan layanan 10% dari setiap transaksi lunas akan tercatat otomatis di sini."
                />
              </div>
            ) : (
              <>
                <div className="mt-4 space-y-3 md:hidden">
                  {treasuryEntries.map((entry) => {
                    const amountValue = Number(entry.amount);
                    const grossValue = Number(entry.gross_sale_amount);
                    const isPositive = amountValue >= 0;
                    const orderCode = entry.orders?.order_code;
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
                        {orderCode && (
                          <p className="mt-1 font-mono text-[11px] text-neutral-400">
                            {orderCode}
                          </p>
                        )}
                        <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                          <span className="text-[11px] text-neutral-400">
                            Transaksi: {grossValue > 0 ? formatRupiah(grossValue) : '—'}
                          </span>
                          <span
                            className={`font-bold ${
                              isPositive ? 'text-lime-300' : 'text-red-300'
                            }`}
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
                        <th className="py-3 pr-4">Keterangan</th>
                        <th className="py-3 pr-4 text-right">Nilai Transaksi</th>
                        <th className="py-3 text-right">Jumlah Kas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {treasuryEntries.map((entry) => {
                        const amountValue = Number(entry.amount);
                        const grossValue = Number(entry.gross_sale_amount);
                        const isPositive = amountValue >= 0;
                        const orderCode = entry.orders?.order_code;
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
                            <td className="max-w-sm py-3 pr-4 text-neutral-200">
                              <p className="break-words">
                                {entry.description || TREASURY_ENTRY_LABEL[entry.entry_type]}
                              </p>
                              {orderCode && (
                                <p className="mt-0.5 font-mono text-[11px] text-neutral-500">
                                  {orderCode}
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
