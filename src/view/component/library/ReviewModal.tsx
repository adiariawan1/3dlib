import { useState, type FormEvent } from 'react';
import { deleteAssetReview, saveAssetReview } from '../../../lib/api/reviews.api';
import { getErrorMessage } from '../../../lib/format';
import { MAX_REVIEW_COMMENT_LENGTH, MAX_REVIEW_TITLE_LENGTH } from '../constants';
import { StarRating } from '../StarRating';
import type { PurchasedAssetEntry } from './useBuyerLibrary';

interface ReviewModalProps {
  entry: PurchasedAssetEntry;
  buyerId: string;
  onClose: () => void;
  onSaved: () => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Perlu banyak perbaikan',
  2: 'Kurang sesuai ekspektasi',
  3: 'Cukup baik',
  4: 'Sangat bagus & rapi',
  5: 'Kualitas produksi luar biasa',
};

export function ReviewModal({ entry, buyerId, onClose, onSaved }: ReviewModalProps) {
  const existing = entry.review;
  const asset = entry.orderItem.assets;

  const [rating, setRating] = useState<number>(existing?.rating ?? 5);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [comment, setComment] = useState(existing?.comment ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await saveAssetReview({
        reviewId: existing?.id,
        assetId: entry.orderItem.asset_id,
        buyerId,
        orderItemId: entry.orderItem.id,
        rating,
        title,
        comment,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, 'Gagal menyimpan ulasan terverifikasi'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!existing) return;
    setError(null);
    setBusy(true);
    try {
      await deleteAssetReview(existing.id, buyerId);
      onSaved();
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, 'Gagal menghapus ulasan'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/12 bg-[#101612] p-5 shadow-[0_32px_72px_-16px_rgba(0,0,0,0.92)] ring-1 ring-inset ring-white/[0.06] sm:p-7">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            {asset?.thumbnail_url && (
              <img
                src={asset.thumbnail_url}
                alt={asset.title}
                className="h-12 w-12 rounded-xl object-cover"
              />
            )}
            <div>
              <span className="inline-block rounded-full bg-lime-400/15 px-2.5 py-0.5 text-[10px] font-semibold text-lime-300">
                Pembelian Terverifikasi • {entry.orderCode}
              </span>
              <h3 className="mt-1 text-base font-bold text-white">
                {existing ? 'Edit Ulasan Anda' : 'Tulis Ulasan Pembeli'}
              </h3>
              <p className="text-xs text-neutral-400">{asset?.title ?? 'Aset 3D'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/20 px-3 py-1 text-xs text-neutral-300 hover:bg-white/10"
          >
            Tutup
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-2xl border border-red-400/35 bg-red-500/10 p-3 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="rounded-2xl border border-white/10 bg-black/25 p-4 text-center">
            <p className="text-xs text-neutral-400">Penilaian Anda untuk kualitas model &amp; berkas .blend</p>
            <div className="mt-2.5 flex justify-center">
              <StarRating value={rating} onChange={setRating} size="lg" />
            </div>
            <p className="mt-2 text-xs font-medium text-lime-300">
              {rating} / 5 — {RATING_LABELS[rating]}
            </p>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label className="font-medium text-neutral-300">Judul Singkat (Opsional)</label>
              <span className="text-[11px] text-neutral-500">
                {title.length}/{MAX_REVIEW_TITLE_LENGTH}
              </span>
            </div>
            <input
              type="text"
              maxLength={MAX_REVIEW_TITLE_LENGTH}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Topologi sangat bersih dan siap animasi"
              className="w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-xs text-white placeholder-neutral-500 outline-none focus:border-lime-400"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label className="font-medium text-neutral-300">Ulasan Detail (Opsional)</label>
              <span className="text-[11px] text-neutral-500">
                {comment.length}/{MAX_REVIEW_COMMENT_LENGTH}
              </span>
            </div>
            <textarea
              rows={4}
              maxLength={MAX_REVIEW_COMMENT_LENGTH}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Bagikan pengalaman Anda menggunakan model ini di Blender (UV map, shader, rig, kompatibilitas versi)..."
              className="w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-xs text-white placeholder-neutral-500 outline-none focus:border-lime-400"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            {existing ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDelete()}
                className="rounded-xl border border-red-400/35 px-4 py-2.5 text-xs text-red-300 hover:bg-red-500/15 disabled:opacity-60"
              >
                Hapus Ulasan
              </button>
            ) : (
              <span />
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-white/15 px-4 py-2.5 text-xs text-neutral-300 hover:bg-white/10"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-lime-400 px-5 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-lime-300 disabled:opacity-60"
              >
                {busy ? 'Menyimpan...' : existing ? 'Simpan Perubahan' : 'Kirim Ulasan'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
