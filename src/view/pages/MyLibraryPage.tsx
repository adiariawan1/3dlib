import { useState } from 'react';
import { Link } from 'react-router-dom';
import { downloadPurchasedAsset } from '../../lib/api/orders.api';
import {
  formatBytes,
  formatDate,
  formatDateTime,
  formatNumber,
  formatRupiah,
  getErrorMessage,
} from '../../lib/format';
import type { PaymentStatus } from '../../types/database.types';
import { EmptyState } from '../component/EmptyState';
import { GlassCard } from '../component/GlassCard';
import { useMarketplace } from '../component/marketplaceContext';
import { PaymentSimulationModal } from '../component/PaymentSimulationModal';
import { SectionHeading } from '../component/SectionHeading';
import { StarRating } from '../component/StarRating';
import { StatCard } from '../component/StatCard';
import type { LibraryTab, SimulatedOrderTarget } from '../component/types';
import { ReviewModal } from '../component/library/ReviewModal';
import {
  useBuyerLibrary,
  type PurchasedAssetEntry,
} from '../component/library/useBuyerLibrary';

type ReviewFilter = 'all' | 'reviewed' | 'unreviewed';

const ORDER_STATUS_STYLE: Record<PaymentStatus, string> = {
  paid: 'bg-lime-400/15 text-lime-300',
  pending: 'bg-amber-400/15 text-amber-300',
  failed: 'bg-red-400/15 text-red-300',
  refunded: 'bg-neutral-400/15 text-neutral-300',
};

const ORDER_STATUS_LABEL: Record<PaymentStatus, string> = {
  paid: 'Lunas',
  pending: 'Menunggu Pembayaran',
  failed: 'Gagal',
  refunded: 'Dikembalikan',
};

export function MyLibraryPage() {
  const { profile, sessionReady, openAuthModal } = useMarketplace();
  const library = useBuyerLibrary(profile ? profile.id : null);

  const [activeTab, setActiveTab] = useState<LibraryTab>('collection');
  const [search, setSearch] = useState('');
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  const [downloadingItemId, setDownloadingItemId] = useState<string | null>(null);
  const [activeReviewEntry, setActiveReviewEntry] = useState<PurchasedAssetEntry | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<SimulatedOrderTarget | null>(null);
  const [actionMessage, setActionMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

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
          title="Masuk ke Pustaka Saya"
          description="Akses unduhan berkas .blend, riwayat transaksi, dan ulasan terverifikasi Anda."
          action={
            <>
              <button
                type="button"
                onClick={openAuthModal}
                className="rounded-xl bg-lime-400 px-6 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-lime-300"
              >
                Masuk
              </button>
              <Link
                to="/"
                className="rounded-xl border border-white/20 px-5 py-2.5 text-xs text-neutral-300 transition hover:bg-white/10"
              >
                Katalog
              </Link>
            </>
          }
        />
      </section>
    );
  }

  const isSeller = profile.role === 'seller';
  const isAdmin = profile.role === 'admin';

  const totalDownloads = library.purchasedAssets.reduce(
    (sum, entry) => sum + Number(entry.orderItem.download_count),
    0
  );
  const reviewedCount = library.purchasedAssets.filter((entry) => entry.review !== null).length;
  const pendingOrdersCount = library.orders.filter((order) => order.status === 'pending').length;

  const filteredCollection = library.purchasedAssets.filter((entry) => {
    if (reviewFilter === 'reviewed' && !entry.review) return false;
    if (reviewFilter === 'unreviewed' && entry.review) return false;
    if (search.trim() !== '') {
      const q = search.trim().toLowerCase();
      const title = entry.orderItem.assets?.title.toLowerCase() ?? '';
      if (!title.includes(q) && !entry.orderCode.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const handleDownload = async (orderItemId: string, filePath: string, assetTitle: string) => {
    setDownloadingItemId(orderItemId);
    setActionMessage(null);
    try {
      const signedUrl = await downloadPurchasedAsset(orderItemId, filePath);
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
      setActionMessage({
        type: 'success',
        text: `Tautan unduhan untuk "${assetTitle}" siap (berlaku 60 detik).`,
      });
      library.refresh();
    } catch (err) {
      setActionMessage({
        type: 'error',
        text: getErrorMessage(err, 'Gagal membuat tautan unduhan'),
      });
    } finally {
      setDownloadingItemId(null);
    }
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <SectionHeading title="Pustaka Saya" className="justify-start" />
          <p className="mt-2 text-xs text-neutral-400">
            {isSeller
              ? `Pembelian pribadi @${profile.username} — terpisah dari Studio Kreator.`
              : `Koleksi model Blender dan riwayat pesanan @${profile.username}.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSeller && (
            <Link
              to="/studio"
              className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-neutral-200 transition hover:border-lime-400/50 hover:text-lime-300"
            >
              Studio Kreator
            </Link>
          )}
          {isAdmin && (
            <Link
              to="/admin"
              className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-neutral-200 transition hover:border-amber-400/50 hover:text-amber-300"
            >
              Moderasi Admin
            </Link>
          )}
          <button
            type="button"
            onClick={library.refresh}
            className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs text-neutral-200 transition hover:border-white/30 hover:text-white"
          >
            Segarkan
          </button>
          <Link
            to="/#top-selling"
            className="rounded-xl bg-lime-400 px-4 py-2 text-xs font-bold text-neutral-950 transition hover:bg-lime-300"
          >
            Cari Aset
          </Link>
        </div>
      </div>

      {/* METRIK RINGKAS */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Aset Siap Unduh"
          value={formatNumber(library.purchasedAssets.length)}
          hint="Pesanan lunas"
          accent
          loading={library.loading && library.orders.length === 0}
        />
        <StatCard
          label="Total Unduhan"
          value={`${formatNumber(totalDownloads)}x`}
          hint="Tautan unduhan aman sekali pakai"
          loading={library.loading && library.orders.length === 0}
        />
        <StatCard
          label="Ulasan"
          value={`${reviewedCount} / ${library.purchasedAssets.length}`}
          hint="Ulasan terverifikasi"
          loading={library.loading && library.orders.length === 0}
        />
        <StatCard
          label="Transaksi"
          value={formatNumber(library.orders.length)}
          hint={
            pendingOrdersCount > 0 ? `${pendingOrdersCount} menunggu pembayaran` : 'Semua selesai'
          }
          loading={library.loading && library.orders.length === 0}
        />
      </div>

      {library.error && (
        <div className="mb-5 rounded-2xl border border-red-400/35 bg-red-500/10 p-4 text-xs text-red-200">
          {library.error}
        </div>
      )}

      {actionMessage && (
        <div
          className={`mb-5 rounded-2xl border p-4 text-xs ${
            actionMessage.type === 'success'
              ? 'border-lime-400/35 bg-lime-400/10 text-lime-200'
              : 'border-red-400/35 bg-red-500/10 text-red-200'
          }`}
        >
          {actionMessage.text}
        </div>
      )}

      {/* TAB NAVIGASI + FILTER */}
      <GlassCard className="mb-6 rounded-[28px] p-4 sm:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('collection')}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                activeTab === 'collection'
                  ? 'bg-lime-400 text-neutral-950'
                  : 'bg-white/5 text-neutral-300 hover:bg-white/10'
              }`}
            >
              Koleksi ({library.purchasedAssets.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                activeTab === 'orders'
                  ? 'bg-lime-400 text-neutral-950'
                  : 'bg-white/5 text-neutral-300 hover:bg-white/10'
              }`}
            >
              Pesanan ({library.orders.length})
            </button>
          </div>

          {activeTab === 'collection' && (
            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'unreviewed', 'reviewed'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setReviewFilter(status)}
                  className={`rounded-xl px-3 py-1.5 text-xs transition ${
                    reviewFilter === status
                      ? 'border border-lime-400/40 bg-lime-400/15 text-lime-200'
                      : 'border border-white/10 bg-white/[0.03] text-neutral-400 hover:text-white'
                  }`}
                >
                  {status === 'all'
                    ? 'Semua'
                    : status === 'unreviewed'
                      ? 'Belum Diulas'
                      : 'Sudah Diulas'}
                </button>
              ))}
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari aset / kode order..."
                className="w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-1.5 text-xs text-white placeholder-neutral-500 outline-none focus:border-lime-400 sm:w-52"
              />
            </div>
          )}
        </div>
      </GlassCard>

      {/* KONTEN TAB 1: KOLEKSI SIAP UNDUH */}
      {activeTab === 'collection' && (
        <>
          {library.loading && library.purchasedAssets.length === 0 ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {[1, 2].map((skeleton) => (
                <GlassCard key={skeleton} className="h-56 animate-pulse rounded-[28px] p-6">
                  <div className="h-full w-full" />
                </GlassCard>
              ))}
            </div>
          ) : filteredCollection.length === 0 ? (
            <EmptyState
              title={
                library.purchasedAssets.length === 0
                  ? 'Pustaka masih kosong'
                  : 'Tidak ada aset yang cocok'
              }
              description={
                library.purchasedAssets.length === 0
                  ? 'Aset dari pesanan yang sudah lunas akan muncul di sini.'
                  : 'Coba ubah filter atau kata kunci pencarian.'
              }
              action={
                library.purchasedAssets.length === 0 ? (
                  <Link
                    to="/#top-selling"
                    className="rounded-xl bg-lime-400 px-6 py-2.5 text-xs font-bold text-neutral-950 hover:bg-lime-300"
                  >
                    Jelajahi Katalog
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setReviewFilter('all');
                      setSearch('');
                    }}
                    className="rounded-xl border border-lime-400/40 px-4 py-2 text-xs text-lime-300 hover:bg-lime-400/15"
                  >
                    Reset Filter
                  </button>
                )
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {filteredCollection.map((entry) => {
                const { orderItem, review } = entry;
                const asset = orderItem.assets;
                const isDownloading = downloadingItemId === orderItem.id;
                const creatorName =
                  asset?.profiles?.store_name || asset?.profiles?.username || 'Studio 3DLib';

                return (
                  <GlassCard key={orderItem.id} className="flex flex-col rounded-[28px] p-5">
                    <div className="flex flex-col gap-4 sm:flex-row">
                      {asset?.thumbnail_url ? (
                        <img
                          src={asset.thumbnail_url}
                          alt={asset.title}
                          className="h-44 w-full shrink-0 rounded-2xl object-cover sm:h-24 sm:w-24"
                        />
                      ) : (
                        <div className="flex h-44 w-full shrink-0 items-center justify-center rounded-2xl bg-white/5 text-xs text-neutral-500 sm:h-24 sm:w-24">
                          3D
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-lime-400/15 px-2.5 py-0.5 text-[10px] font-semibold text-lime-300">
                            {asset?.categories?.name ?? 'Blender Asset'}
                          </span>
                          <span className="font-mono text-[10px] text-neutral-500">
                            {entry.orderCode}
                          </span>
                        </div>

                        <h3 className="mt-1.5 truncate text-base font-bold text-white">
                          {asset?.title ?? 'Aset Tidak Tersedia'}
                        </h3>
                        <p className="text-xs text-neutral-400">{creatorName}</p>

                        <div className="mt-2 flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] text-neutral-400">
                          {asset && <span>{asset.blender_version}</span>}
                          {asset && <span>• {asset.render_engine}</span>}
                          {asset && <span>• {formatBytes(asset.file_size_bytes)}</span>}
                          {asset && <span className="capitalize">• {asset.license}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/25 px-3.5 py-2.5 text-[11px] text-neutral-300">
                      <span>Dibeli {formatDate(entry.paidAt ?? entry.orderCreatedAt)}</span>
                      <span>
                        Diunduh <strong className="text-white">{orderItem.download_count}x</strong>
                      </span>
                    </div>

                    {review && (
                      <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-neutral-200">Ulasan Anda</span>
                          <StarRating value={review.rating} size="sm" />
                        </div>
                        {review.title && (
                          <p className="mt-1 font-medium text-white">{review.title}</p>
                        )}
                        {review.comment && (
                          <p className="mt-1 line-clamp-2 text-neutral-300">{review.comment}</p>
                        )}
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap gap-2 pt-1">
                      {asset ? (
                        <button
                          type="button"
                          disabled={isDownloading}
                          onClick={() =>
                            void handleDownload(orderItem.id, asset.file_path, asset.title)
                          }
                          className="flex-1 rounded-xl bg-lime-400 px-4 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-lime-300 disabled:opacity-60"
                        >
                          {isDownloading ? 'Menyiapkan...' : 'Unduh .blend'}
                        </button>
                      ) : (
                        <span className="flex-1 rounded-xl border border-white/10 px-4 py-2.5 text-center text-xs text-neutral-500">
                          Berkas dihapus kreator
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (library.reviewsWarning) {
                            setActionMessage({
                              type: 'error',
                              text: library.reviewsWarning,
                            });
                            return;
                          }
                          setActiveReviewEntry(entry);
                        }}
                        className="rounded-xl border border-white/20 px-4 py-2.5 text-xs font-semibold text-white transition hover:border-lime-400/50 hover:text-lime-200"
                      >
                        {review ? 'Edit Ulasan' : 'Tulis Ulasan'}
                      </button>
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* KONTEN TAB 2: RIWAYAT PESANAN */}
      {activeTab === 'orders' && (
        <>
          {library.loading && library.orders.length === 0 ? (
            <div className="space-y-4">
              {[1, 2].map((skeleton) => (
                <GlassCard key={skeleton} className="h-36 animate-pulse rounded-3xl p-6">
                  <div className="h-full w-full" />
                </GlassCard>
              ))}
            </div>
          ) : library.orders.length === 0 ? (
            <EmptyState
              title="Belum ada transaksi"
              description="Pesanan yang Anda buat akan tercatat di sini."
              action={
                <Link
                  to="/#top-selling"
                  className="rounded-xl bg-lime-400 px-6 py-2.5 text-xs font-bold text-neutral-950 hover:bg-lime-300"
                >
                  Jelajahi Katalog
                </Link>
              }
            />
          ) : (
            <div className="space-y-4">
              {library.orders.map((order) => (
                <GlassCard key={order.id} className="rounded-3xl p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono text-sm font-bold text-white">
                          {order.order_code}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${ORDER_STATUS_STYLE[order.status]}`}
                        >
                          {ORDER_STATUS_LABEL[order.status]}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-neutral-400">
                        {formatDateTime(order.created_at)}
                        {order.payment_method ? ` • ${order.payment_method}` : ''}
                        {order.paid_at ? ` • Lunas ${formatDateTime(order.paid_at)}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <p className="text-lg font-bold text-lime-300">
                        {formatRupiah(order.total_amount)}
                      </p>
                      {order.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() =>
                            setPaymentTarget({
                              id: order.id,
                              orderCode: order.order_code,
                              totalAmount: Number(order.total_amount),
                              itemCount: order.order_items.length,
                            })
                          }
                          className="rounded-xl bg-lime-400 px-3.5 py-2 text-xs font-bold text-neutral-950 transition hover:bg-lime-300"
                        >
                          Bayar Sekarang
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 space-y-2">
                    {order.order_items.map((item) => {
                      const asset = item.assets;
                      const isDownloading = downloadingItemId === item.id;
                      return (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-black/25 p-3 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            {asset?.thumbnail_url && (
                              <img
                                src={asset.thumbnail_url}
                                alt={asset.title}
                                className="h-11 w-11 shrink-0 rounded-xl object-cover"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-white">
                                {asset?.title ?? 'Model 3D'}
                              </p>
                              <p className="text-[11px] text-neutral-400">
                                {formatRupiah(item.price_at_purchase)} • Diunduh{' '}
                                {item.download_count}x
                              </p>
                            </div>
                          </div>

                          {order.status === 'paid' && asset ? (
                            <button
                              type="button"
                              disabled={isDownloading}
                              onClick={() =>
                                void handleDownload(item.id, asset.file_path, asset.title)
                              }
                              className="rounded-lg bg-lime-400 px-3.5 py-1.5 font-bold text-neutral-950 transition hover:bg-lime-300 disabled:opacity-60"
                            >
                              {isDownloading ? 'Memproses...' : 'Unduh .blend'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-neutral-500">
                              {order.status === 'pending'
                                ? 'Menunggu Pembayaran'
                                : ORDER_STATUS_LABEL[order.status]}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </GlassCard>
              ))}
            </div>
          )}
        </>
      )}

      {/* MODAL ULASAN TERVERIFIKASI */}
      {activeReviewEntry && (
        <ReviewModal
          key={`${activeReviewEntry.orderItem.id}-${activeReviewEntry.review?.id ?? 'new'}`}
          entry={activeReviewEntry}
          buyerId={profile.id}
          onClose={() => setActiveReviewEntry(null)}
          onSaved={() => {
            setActionMessage({
              type: 'success',
              text: 'Ulasan berhasil disimpan.',
            });
            library.refresh();
          }}
        />
      )}

      {/* MODAL SIMULASI PEMBAYARAN */}
      <PaymentSimulationModal
        order={paymentTarget}
        onClose={() => setPaymentTarget(null)}
        onPaid={(paidOrder) => {
          setActionMessage({
            type: 'success',
            text: `Pembayaran ${paidOrder.order_code} berhasil.`,
          });
          setActiveTab('collection');
          library.refresh();
        }}
      />
    </section>
  );
}
