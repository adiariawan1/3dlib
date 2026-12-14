import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  fetchAssetRatingSummary,
  fetchAssetReviews,
} from '../../lib/api/reviews.api';
import { formatDate, formatNumber, formatRupiah } from '../../lib/format';
import type { AssetRatingSummaryRow } from '../../types/database.types';
import { useMarketplace } from './marketplaceContext';
import { StarRating } from './StarRating';
import type { MarketplaceAssetItem } from './types';

interface AssetDetailModalProps {
  asset: MarketplaceAssetItem | null;
  onClose: () => void;
  onAddToCart: (asset: MarketplaceAssetItem) => void;
}

type AssetReviewItem = Awaited<ReturnType<typeof fetchAssetReviews>>[number];

interface ReviewsState {
  loaded: boolean;
  summary: AssetRatingSummaryRow | null;
  reviews: AssetReviewItem[];
}

function AssetDetailModalBody({
  asset,
  onClose,
  onAddToCart,
}: {
  asset: MarketplaceAssetItem;
  onClose: () => void;
  onAddToCart: (asset: MarketplaceAssetItem) => void;
}) {
  const navigate = useNavigate();
  const { profile, isInCart } = useMarketplace();

  const galleryImages = useMemo(() => {
    const extras = (asset.preview_images ?? []).filter(
      (url) => url && url !== asset.thumbnail_url
    );
    return [asset.thumbnail_url, ...extras];
  }, [asset.thumbnail_url, asset.preview_images]);

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [reviewsState, setReviewsState] = useState<ReviewsState>({
    loaded: false,
    summary: null,
    reviews: [],
  });

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      fetchAssetRatingSummary(asset.id),
      fetchAssetReviews(asset.id),
    ])
      .then(([summary, reviews]) => {
        if (!cancelled) {
          setReviewsState({ loaded: true, summary, reviews });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setReviewsState({ loaded: true, summary: null, reviews: [] });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [asset.id]);

  const safeIndex = activeImageIndex < galleryImages.length ? activeImageIndex : 0;
  const activeImageUrl = galleryImages[safeIndex] ?? asset.thumbnail_url;

  const isOwnAsset = Boolean(
    profile && (asset.seller_id === profile.id || asset.profiles?.id === profile.id)
  );
  const alreadyInCart = isInCart(asset.id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative max-h-[90dvh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-white/12 bg-[#101612] p-5 shadow-[0_32px_72px_-16px_rgba(0,0,0,0.92)] ring-1 ring-inset ring-white/[0.06] sm:p-8">
        <button
          type="button"
          aria-label="Tutup"
          onClick={onClose}
          className="absolute right-5 top-5 flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 transition hover:bg-white/10 hover:text-white"
        >
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
          </svg>
        </button>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-12">
          {/* GALERI MULTI-SUDUT */}
          <div className="sm:col-span-5">
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black/30">
              <img
                src={activeImageUrl}
                alt={`${asset.title} — pratinjau ${safeIndex + 1}`}
                className="h-60 w-full object-cover"
              />
              {galleryImages.length > 1 && (
                <span className="absolute bottom-2 right-2 rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                  {safeIndex + 1} / {galleryImages.length}
                </span>
              )}
            </div>

            {galleryImages.length > 1 && (
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                {galleryImages.map((url, idx) => (
                  <button
                    key={`${url}-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIndex(idx)}
                    aria-label={`Tampilkan sudut ${idx + 1}`}
                    className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl border transition ${
                      idx === safeIndex
                        ? 'border-lime-400 ring-2 ring-lime-400/40'
                        : 'border-white/15 opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={url} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* SPESIFIKASI TEKNIS BLENDER */}
          <div className="min-w-0 sm:col-span-7">
            <div className="flex flex-wrap items-center gap-2 pr-10">
              <span className="rounded-full bg-lime-400/15 px-3 py-1 text-xs font-medium text-lime-300">
                {asset.categories?.name ?? '3D Model'}
              </span>
              {reviewsState.summary && reviewsState.summary.review_count > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-neutral-200">
                  <StarRating value={reviewsState.summary.average_rating} size="sm" />
                  <strong>{reviewsState.summary.average_rating.toFixed(1)}</strong>
                  <span className="text-neutral-400">
                    ({reviewsState.summary.review_count})
                  </span>
                </span>
              )}
            </div>

            <h3 className="mt-2.5 text-2xl font-bold text-white">{asset.title}</h3>
            <p className="mt-1 text-xs text-neutral-400">
              {asset.profiles?.store_name || asset.profiles?.username || 'Studio 3DLib'}
            </p>

            <p className="mt-3 text-sm leading-relaxed text-neutral-300">
              {asset.description || 'Berkas sumber Blender siap pakai.'}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-black/25 p-3.5 text-xs text-neutral-300">
              <div>
                <span className="text-neutral-500">Versi Blender:</span>{' '}
                <strong className="text-white">{asset.blender_version}</strong>
              </div>
              <div>
                <span className="text-neutral-500">Render Engine:</span>{' '}
                <strong className="text-white">{asset.render_engine}</strong>
              </div>
              <div>
                <span className="text-neutral-500">Poligon:</span>{' '}
                <strong className="text-white">
                  {asset.poly_count !== null ? formatNumber(asset.poly_count) : '—'}
                </strong>
              </div>
              <div>
                <span className="text-neutral-500">Rigged:</span>{' '}
                <strong className="text-white">{asset.is_rigged ? 'Ya' : 'Tidak'}</strong>
              </div>
              <div>
                <span className="text-neutral-500">Tekstur PBR:</span>{' '}
                <strong className="text-white">{asset.has_textures ? 'Ya' : 'Tidak'}</strong>
              </div>
              <div>
                <span className="text-neutral-500">Lisensi:</span>{' '}
                <strong className="capitalize text-white">{asset.license}</strong>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <span className="text-2xl font-bold text-white">
                {formatRupiah(asset.price)}
              </span>

              {isOwnAsset ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('/studio/assets');
                  }}
                  className="rounded-xl bg-lime-400 px-5 py-2.5 text-sm font-bold text-neutral-950 transition hover:bg-lime-300"
                >
                  Kelola di Studio
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onAddToCart(asset);
                    onClose();
                  }}
                  className="rounded-xl bg-lime-400 px-6 py-2.5 text-sm font-bold text-neutral-950 transition hover:bg-lime-300"
                >
                  {alreadyInCart ? 'Lihat di Keranjang' : 'Tambah ke Keranjang'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ULASAN PEMBELI TERVERIFIKASI */}
        <div className="mt-7 border-t border-white/10 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-white">
              Ulasan ({reviewsState.reviews.length})
            </h4>
            {reviewsState.summary && reviewsState.summary.review_count > 0 && (
              <div className="flex items-center gap-2 text-xs text-neutral-300">
                <StarRating value={reviewsState.summary.average_rating} size="sm" />
                <span>
                  {reviewsState.summary.average_rating.toFixed(1)} ({reviewsState.summary.review_count})
                </span>
              </div>
            )}
          </div>

          {!reviewsState.loaded ? (
            <div className="mt-3 h-16 animate-pulse rounded-2xl bg-white/5" />
          ) : reviewsState.reviews.length === 0 ? (
            <p className="mt-3 rounded-2xl border border-dashed border-white/10 bg-black/20 p-4 text-center text-xs text-neutral-500">
              Belum ada ulasan.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {reviewsState.reviews.map((review) => (
                <div
                  key={review.id}
                  className="rounded-2xl border border-white/10 bg-black/25 p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-white">
                      {review.profiles?.full_name ||
                        `@${review.profiles?.username ?? 'pembeli'}`}
                    </span>
                    <StarRating value={review.rating} size="sm" />
                  </div>
                  {review.title && (
                    <p className="mt-1.5 font-semibold text-neutral-100">{review.title}</p>
                  )}
                  {review.comment && (
                    <p className="mt-1 leading-relaxed text-neutral-300">{review.comment}</p>
                  )}
                  <p className="mt-2 text-[10px] text-neutral-500">
                    {formatDate(review.created_at)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AssetDetailModal({
  asset,
  onClose,
  onAddToCart,
}: AssetDetailModalProps) {
  if (!asset) return null;

  return (
    <AssetDetailModalBody
      key={asset.id}
      asset={asset}
      onClose={onClose}
      onAddToCart={onAddToCart}
    />
  );
}
