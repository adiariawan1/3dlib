import { Link } from 'react-router-dom';
import type { SellerBalanceSummary } from '../../../lib/api/orders.api';
import { formatDate, formatNumber, formatRupiah } from '../../../lib/format';
import { ASSET_STATUS_LABEL, ASSET_STATUS_STYLE } from '../constants';
import { EmptyState } from '../EmptyState';
import { GlassCard } from '../GlassCard';
import { StarRating } from '../StarRating';
import { StatCard } from '../StatCard';
import {
  buildMonthlyRevenue,
  buildTopAssets,
  computeOverallRating,
} from './studioMetrics';
import type { SellerStudioData } from './useSellerStudio';

interface OverviewSectionProps {
  data: SellerStudioData | null;
  balance: SellerBalanceSummary | null;
  loading: boolean;
  platformFeePercent?: number;
}

export function OverviewSection({
  data,
  balance,
  loading,
  platformFeePercent = 10,
}: OverviewSectionProps) {
  const feePercentLabel = Number(platformFeePercent).toLocaleString('id-ID', {
    maximumFractionDigits: 2,
  });
  const assets = data?.assets ?? [];
  const ledgers = data?.ledgers ?? [];
  const ratings = data?.ratings ?? [];
  const recentReviews = data?.recentReviews ?? [];

  const saleEntries = ledgers.filter(
    (entry) => entry.entry_type === 'sale' || entry.entry_type === 'sale_income'
  );
  const publishedCount = assets.filter((asset) => asset.status === 'published').length;
  const pendingCount = assets.filter((asset) => asset.status === 'pending_review').length;
  const rejectedCount = assets.filter((asset) => asset.status === 'rejected').length;

  const monthlyRevenue = buildMonthlyRevenue(ledgers, 6);
  const maxMonthlyNet = Math.max(...monthlyRevenue.map((point) => point.net), 1);
  const topAssets = buildTopAssets(ledgers, assets, 5);
  const overallRating = computeOverallRating(ratings);

  return (
    <div className="space-y-6">
      {/* 1. KARTU METRIK UTAMA */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Saldo Bersih Tersedia"
          value={formatRupiah(balance?.availableBalance ?? 0)}
          hint={
            balance && balance.pendingPayoutAmount > 0
              ? `${formatRupiah(balance.pendingPayoutAmount)} menunggu pencairan`
              : 'Siap ditarik ke rekening'
          }
          accent
          loading={loading && !balance}
        />
        <StatCard
          label="Total Pendapatan Bersih"
          value={formatRupiah(balance?.totalEarnedNet ?? 0)}
          hint={`${formatNumber(saleEntries.length)} transaksi penjualan`}
          loading={loading && !balance}
        />
        <StatCard
          label="Katalog Aset 3D"
          value={`${formatNumber(publishedCount)} / ${formatNumber(assets.length)}`}
          hint={
            pendingCount > 0 || rejectedCount > 0
              ? `${pendingCount} ditinjau • ${rejectedCount} perlu revisi`
              : 'Semua aset aktif di etalase'
          }
          loading={loading && !data}
        />
        <StatCard
          label="Rating Rata-Rata"
          value={
            overallRating.count > 0 ? (
              <span className="inline-flex items-center gap-2">
                <span>{overallRating.average.toFixed(1)}</span>
                <StarRating value={overallRating.average} size="sm" />
              </span>
            ) : (
              'Belum ada'
            )
          }
          hint={
            overallRating.count > 0
              ? `Dari ${formatNumber(overallRating.count)} ulasan terverifikasi`
              : 'Ulasan muncul setelah pembeli mengulas'
          }
          loading={loading && !data}
        />
      </div>

      {/* 2. GRAFIK PENDAPATAN 6 BULAN + STATUS ASET */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <GlassCard className="rounded-[28px] p-6 xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-white">Tren Pendapatan Bersih (6 Bulan)</h2>
              <p className="text-xs text-neutral-400">
                Pemasukan bersih penjual setelah potongan layanan {feePercentLabel}%
              </p>
            </div>
            <Link
              to="/studio/ledger"
              className="rounded-xl border border-white/15 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-lime-400/40 hover:text-lime-300"
            >
              Lihat Buku Besar
            </Link>
          </div>

          {saleEntries.length === 0 && !loading ? (
            <div className="mt-8 rounded-2xl border border-dashed border-white/10 bg-black/20 p-8 text-center">
              <p className="text-sm font-medium text-neutral-300">
                Belum ada transaksi penjualan tercatat
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                Pendapatan otomatis masuk ke buku besar begitu pesanan pembeli berstatus lunas.
              </p>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-6 items-end gap-1.5 sm:gap-3">
              {monthlyRevenue.map((point) => {
                const heightPct = point.net > 0 ? Math.max(12, Math.round((point.net / maxMonthlyNet) * 100)) : 4;
                return (
                  <div key={point.key} className="flex min-w-0 flex-col items-center gap-2">
                    <span className="text-[10px] font-medium text-neutral-400">
                      {point.sales > 0 ? `${point.sales}x` : ''}
                    </span>
                    <div className="flex h-32 w-full items-end rounded-xl bg-white/[0.03] p-1 sm:h-40 sm:rounded-2xl sm:p-1.5">
                      <div
                        title={`${point.label}: ${formatRupiah(point.net)} (${point.sales} penjualan)`}
                        style={{ height: `${heightPct}%` }}
                        className={`w-full rounded-lg transition-all duration-500 sm:rounded-xl ${
                          point.net > 0
                            ? 'bg-gradient-to-t from-lime-500/80 to-lime-300'
                            : 'bg-white/10'
                        }`}
                      />
                    </div>
                    <div className="w-full text-center">
                      <p className="text-[11px] font-medium text-neutral-200 sm:text-xs">{point.label}</p>
                      <p className="hidden truncate text-[10px] text-neutral-500 sm:block">
                        {point.net > 0 ? formatRupiah(point.net) : 'Rp 0'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>

        <GlassCard className="rounded-[28px] p-6 xl:col-span-4">
          <h2 className="text-base font-bold text-white">Ringkasan Status Aset</h2>
          <p className="mt-0.5 text-xs text-neutral-400">
            Distribusi moderasi produk Anda di 3DLib.
          </p>

          <div className="mt-5 space-y-3">
            {(['published', 'pending_review', 'rejected', 'draft'] as const).map((status) => {
              const count = assets.filter((asset) => asset.status === status).length;
              const pct = assets.length > 0 ? Math.round((count / assets.length) * 100) : 0;
              return (
                <div key={status} className="rounded-2xl border border-white/10 bg-black/20 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className={`rounded-full px-2.5 py-0.5 font-medium ${ASSET_STATUS_STYLE[status]}`}>
                      {ASSET_STATUS_LABEL[status]}
                    </span>
                    <span className="font-semibold text-white">
                      {count} <span className="text-neutral-500">({pct}%)</span>
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full rounded-full bg-lime-400/80 transition-all"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <Link
            to="/studio/upload"
            className="mt-5 block w-full rounded-xl bg-lime-400 py-2.5 text-center text-xs font-bold text-neutral-950 transition hover:bg-lime-300"
          >
            + Unggah Aset 3D Baru
          </Link>
        </GlassCard>
      </div>

      {/* 3. ASET TERLARIS & ULASAN TERBARU */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <GlassCard className="rounded-[28px] p-6 xl:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Aset Terlaris Studio</h2>
            <Link to="/studio/assets" className="text-xs text-lime-300 hover:underline">
              Kelola Semua
            </Link>
          </div>

          {topAssets.length === 0 ? (
            <div className="mt-6">
              <EmptyState
                className="max-w-none border-dashed bg-black/20 p-6 shadow-none"
                title="Belum Ada Data Penjualan Aset"
                description="Setelah aset Anda disetujui dan dibeli pengguna, peringkat aset terlaris akan tampil di sini."
                action={
                  <Link
                    to="/studio/upload"
                    className="rounded-xl border border-lime-400/40 px-4 py-2 text-xs text-lime-300 hover:bg-lime-400/15"
                  >
                    Unggah Model Pertama
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {topAssets.map((item, index) => (
                <div
                  key={item.asset.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-lime-400/15 text-xs font-bold text-lime-300">
                      #{index + 1}
                    </span>
                    <img
                      src={item.asset.thumbnail_url}
                      alt={item.asset.title}
                      className="h-11 w-11 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {item.asset.title}
                      </p>
                      <p className="text-xs text-neutral-400">
                        {item.asset.blender_version} • {formatNumber(item.sales)} terjual
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold text-lime-300">{formatRupiah(item.net)}</p>
                    <p className="text-[11px] text-neutral-500">pendapatan bersih</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard className="rounded-[28px] p-6 xl:col-span-5">
          <h2 className="text-base font-bold text-white">Ulasan Pembeli Terbaru</h2>
          <p className="mt-0.5 text-xs text-neutral-400">
            Ulasan langsung dari pembeli terverifikasi.
          </p>

          {recentReviews.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-white/10 bg-black/20 p-6 text-center">
              <p className="text-xs font-medium text-neutral-300">Belum ada ulasan pembeli</p>
              <p className="mt-1 text-[11px] text-neutral-500">
                Pembeli yang telah melunasi pesanan dapat memberikan rating dan ulasan dari halaman Pustaka Saya.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {recentReviews.map((review) => (
                <div
                  key={review.id}
                  className="rounded-2xl border border-white/10 bg-black/20 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-semibold text-white">
                      {review.assets?.title ?? 'Aset 3D'}
                    </p>
                    <StarRating value={review.rating} size="sm" />
                  </div>
                  {review.title && (
                    <p className="mt-1 text-xs font-medium text-lime-200">{review.title}</p>
                  )}
                  {review.comment && (
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-neutral-300">
                      {review.comment}
                    </p>
                  )}
                  <p className="mt-2 text-[10px] text-neutral-500">
                    @{review.profiles?.username ?? 'pembeli'} • {formatDate(review.created_at)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
