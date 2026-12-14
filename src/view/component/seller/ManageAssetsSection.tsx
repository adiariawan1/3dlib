import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  deleteSellerAsset,
  removePublicImages,
  updateSellerAsset,
  uploadPreviewImages,
} from '../../../lib/api/assets.api';
import {
  formatBytes,
  formatDate,
  formatNumber,
  formatRupiah,
  getErrorMessage,
} from '../../../lib/format';
import type {
  AssetRow,
  AssetStatus,
  CategoryRow,
  LicenseType,
  RenderEngineType,
} from '../../../types/database.types';
import {
  ASSET_STATUS_LABEL,
  ASSET_STATUS_STYLE,
  MAX_PREVIEW_IMAGES,
} from '../constants';
import { EmptyState } from '../EmptyState';
import { GlassCard } from '../GlassCard';
import { LocalImagePreview } from '../LocalImagePreview';

interface ManageAssetsSectionProps {
  sellerId: string;
  assets: AssetRow[];
  categories: CategoryRow[];
  loading: boolean;
  onChanged: () => void;
}

type StatusFilter = 'all' | AssetStatus;

interface EditFormState {
  id: string;
  title: string;
  categoryId: string;
  price: string;
  blenderVersion: string;
  renderEngine: RenderEngineType;
  polyCount: string;
  license: LicenseType;
  isRigged: boolean;
  hasTextures: boolean;
  description: string;
  existingPreviews: string[];
  removedPreviews: string[];
  newPreviewFiles: File[];
}

const inputClass =
  'w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs text-white outline-none focus:border-lime-400';

const DECIMAL_PRICE_PATTERN = /^\d+(\.\d{1,2})?$/;

function sanitizeDecimalPriceInput(raw: string): string {
  const normalized = raw.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const dotIndex = normalized.indexOf('.');
  if (dotIndex === -1) return normalized;
  const intPart = normalized.slice(0, dotIndex) || '0';
  const decPart = normalized
    .slice(dotIndex + 1)
    .replace(/\./g, '')
    .slice(0, 2);
  return `${intPart}.${decPart}`;
}

function parseDecimalPrice(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '' || !DECIMAL_PRICE_PATTERN.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100;
}

export function ManageAssetsSection({
  sellerId,
  assets,
  categories,
  loading,
  onChanged,
}: ManageAssetsSectionProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [editForm, setEditForm] = useState<EditFormState | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const categoryMap = new Map(categories.map((cat) => [cat.id, cat.name]));

  const filteredAssets = assets.filter((asset) => {
    if (statusFilter !== 'all' && asset.status !== statusFilter) return false;
    if (search.trim() !== '') {
      const q = search.trim().toLowerCase();
      if (!asset.title.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const startEdit = (asset: AssetRow) => {
    setFeedback(null);
    setEditError(null);
    setEditForm({
      id: asset.id,
      title: asset.title,
      categoryId: asset.category_id ? String(asset.category_id) : '',
      price: sanitizeDecimalPriceInput(String(asset.price)),
      blenderVersion: asset.blender_version,
      renderEngine: asset.render_engine,
      polyCount: asset.poly_count !== null ? String(asset.poly_count) : '',
      license: asset.license,
      isRigged: asset.is_rigged,
      hasTextures: asset.has_textures,
      description: asset.description ?? '',
      existingPreviews: asset.preview_images ?? [],
      removedPreviews: [],
      newPreviewFiles: [],
    });
  };

  const handleAddNewPreviews = (event: ChangeEvent<HTMLInputElement>) => {
    if (!editForm) return;
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;
    const totalCurrent = editForm.existingPreviews.length + editForm.newPreviewFiles.length;
    const allowed = Math.max(0, MAX_PREVIEW_IMAGES - totalCurrent);
    setEditForm({
      ...editForm,
      newPreviewFiles: [...editForm.newPreviewFiles, ...files.slice(0, allowed)],
    });
    event.target.value = '';
  };

  const handleSaveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editForm) return;

    const numericPrice = parseDecimalPrice(editForm.price);
    if (numericPrice === null) {
      setEditError(
        'Harga aset harus berupa angka valid minimal 0 (gunakan titik untuk desimal, mis. 150000 atau 15.50).'
      );
      return;
    }

    const parsedPoly = editForm.polyCount.trim() === '' ? null : Number(editForm.polyCount);
    if (parsedPoly !== null && (!Number.isFinite(parsedPoly) || parsedPoly < 0)) {
      setEditError('Jumlah poligon harus berupa angka valid minimal 0.');
      return;
    }

    setBusy(true);
    setFeedback(null);
    setEditError(null);
    try {
      const uploadedUrls = editForm.newPreviewFiles.length
        ? await uploadPreviewImages(sellerId, editForm.newPreviewFiles)
        : [];

      const mergedPreviews = [...editForm.existingPreviews, ...uploadedUrls];

      await updateSellerAsset(editForm.id, sellerId, {
        title: editForm.title.trim(),
        category_id: editForm.categoryId ? Number(editForm.categoryId) : null,
        price: numericPrice,
        blender_version: editForm.blenderVersion.trim(),
        render_engine: editForm.renderEngine,
        poly_count: parsedPoly,
        license: editForm.license,
        is_rigged: editForm.isRigged,
        has_textures: editForm.hasTextures,
        description: editForm.description.trim() || null,
        preview_images: mergedPreviews,
      });

      if (editForm.removedPreviews.length > 0) {
        await removePublicImages(editForm.removedPreviews);
      }

      setEditForm(null);
      setEditError(null);
      setFeedback({
        type: 'success',
        text: 'Perubahan aset disimpan dan diajukan ulang untuk tinjauan admin.',
      });
      onChanged();
    } catch (err) {
      setEditError(getErrorMessage(err, 'Gagal memperbarui data aset'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (asset: AssetRow) => {
    setBusy(true);
    setFeedback(null);
    try {
      await deleteSellerAsset(asset.id, sellerId, asset.file_path, [
        asset.thumbnail_url,
        ...(asset.preview_images ?? []),
      ]);
      setConfirmDeleteId(null);
      setFeedback({ type: 'success', text: `Aset "${asset.title}" berhasil dihapus.` });
      onChanged();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal menghapus aset (pastikan tidak terikat transaksi).'),
      });
    } finally {
      setBusy(false);
    }
  };

  const parsedEditPricePreview = editForm ? parseDecimalPrice(editForm.price) : null;

  return (
    <div className="space-y-6">
      <GlassCard className="rounded-[28px] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white">Kelola Aset Studio ({assets.length})</h2>
            <p className="mt-0.5 text-xs text-neutral-400">
              Pantau status moderasi, perbarui spesifikasi atau galeri pratinjau, atau hapus aset Anda.
            </p>
          </div>
          <Link
            to="/studio/upload"
            className="rounded-xl bg-lime-400 px-4 py-2 text-xs font-bold text-neutral-950 transition hover:bg-lime-300"
          >
            + Unggah Aset
          </Link>
        </div>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'published', 'pending_review', 'rejected', 'draft'] as const).map((status) => {
              const count =
                status === 'all'
                  ? assets.length
                  : assets.filter((asset) => asset.status === status).length;
              const active = statusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-lime-400 text-neutral-950'
                      : 'bg-white/5 text-neutral-300 hover:bg-white/10'
                  }`}
                >
                  {status === 'all' ? 'Semua' : ASSET_STATUS_LABEL[status]} ({count})
                </button>
              );
            })}
          </div>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul aset..."
            className="w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2 text-xs text-white placeholder-neutral-500 outline-none focus:border-lime-400 sm:w-56"
          />
        </div>

        {feedback && (
          <div
            className={`mt-4 rounded-2xl border p-3.5 text-xs ${
              feedback.type === 'success'
                ? 'border-lime-400/35 bg-lime-400/10 text-lime-200'
                : 'border-red-400/35 bg-red-500/10 text-red-200'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </GlassCard>

      {loading && assets.length === 0 ? (
        <div className="space-y-4">
          {[1, 2, 3].map((item) => (
            <GlassCard key={item} className="h-28 animate-pulse rounded-3xl p-5">
              <div className="h-full w-full" />
            </GlassCard>
          ))}
        </div>
      ) : filteredAssets.length === 0 ? (
        <EmptyState
          title={assets.length === 0 ? 'Belum Ada Aset di Studio' : 'Tidak Ada Aset yang Cocok'}
          description={
            assets.length === 0
              ? 'Mulai unggah model Blender pertama Anda agar dapat ditinjau dan dijual di 3DLib.'
              : 'Ubah filter status atau kata kunci pencarian untuk melihat aset lainnya.'
          }
          action={
            assets.length === 0 ? (
              <Link
                to="/studio/upload"
                className="rounded-xl bg-lime-400 px-6 py-2.5 text-xs font-bold text-neutral-950 hover:bg-lime-300"
              >
                Unggah Aset Pertama
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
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
        <div className="space-y-4">
          {filteredAssets.map((asset) => {
            const previewCount = asset.preview_images?.length ?? 0;
            const confirmingDelete = confirmDeleteId === asset.id;

            return (
              <GlassCard key={asset.id} className="rounded-3xl p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-4">
                    <img
                      src={asset.thumbnail_url}
                      alt={asset.title}
                      className="h-20 w-20 shrink-0 rounded-2xl object-cover"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-bold text-white">{asset.title}</h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${ASSET_STATUS_STYLE[asset.status]}`}
                        >
                          {ASSET_STATUS_LABEL[asset.status]}
                        </span>
                      </div>

                      <p className="mt-1 text-sm font-semibold text-lime-300">
                        {formatRupiah(asset.price)}
                      </p>

                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-neutral-400">
                        <span>{asset.category_id ? (categoryMap.get(asset.category_id) ?? 'Kategori') : 'Tanpa Kategori'}</span>
                        <span>• {asset.blender_version}</span>
                        <span>• {asset.render_engine}</span>
                        <span>• {formatBytes(asset.file_size_bytes)}</span>
                        {asset.poly_count !== null && (
                          <span>• {formatNumber(asset.poly_count)} poly</span>
                        )}
                        <span>• {previewCount} sudut galeri</span>
                        <span>• Diperbarui {formatDate(asset.updated_at)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(asset)}
                      className="rounded-xl border border-white/20 px-3.5 py-2 text-xs font-medium text-white transition hover:border-lime-400/50 hover:text-lime-300"
                    >
                      Edit &amp; Galeri
                    </button>

                    {confirmingDelete ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(asset)}
                          className="rounded-xl bg-red-500 px-3 py-2 text-xs font-bold text-white hover:bg-red-400 disabled:opacity-60"
                        >
                          Ya, Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-xl border border-white/15 px-3 py-2 text-xs text-neutral-300"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(asset.id)}
                        className="rounded-xl border border-red-400/30 px-3.5 py-2 text-xs text-red-300 transition hover:bg-red-500/15"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>

                {asset.status === 'rejected' && asset.rejection_reason && (
                  <div className="mt-4 rounded-2xl border border-red-400/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
                    <strong className="font-semibold">Catatan Moderasi Admin:</strong>{' '}
                    {asset.rejection_reason}
                  </div>
                )}
              </GlassCard>
            );
          })}
        </div>
      )}

      {/* MODAL EDIT ASET */}
      {editForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-white/12 bg-[#101612] p-5 shadow-[0_32px_72px_-16px_rgba(0,0,0,0.92)] ring-1 ring-inset ring-white/[0.06] sm:p-6">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <h3 className="text-lg font-bold text-white">Edit Aset 3D</h3>
                <p className="text-[11px] text-amber-300">
                  Menyimpan perubahan akan mengembalikan status aset ke Menunggu Tinjauan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditForm(null);
                  setEditError(null);
                }}
                className="rounded-xl border border-white/20 px-3 py-1 text-xs text-neutral-300 hover:bg-white/10"
              >
                Tutup
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-5 space-y-4">
              {editError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-400/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
                >
                  {editError}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs text-neutral-300">Judul Aset</label>
                <input
                  type="text"
                  required
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-neutral-300">Kategori</label>
                  <select
                    value={editForm.categoryId}
                    onChange={(e) => setEditForm({ ...editForm, categoryId: e.target.value })}
                    className="w-full rounded-xl border border-white/15 bg-[#131a15] px-3 py-2 text-xs text-white"
                  >
                    <option value="">Tanpa Kategori</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label htmlFor="edit-asset-price" className="text-xs text-neutral-300">
                      Harga (IDR)
                    </label>
                    {parsedEditPricePreview !== null && (
                      <span className="font-mono text-[10px] text-lime-300">
                        {formatRupiah(parsedEditPricePreview)}
                      </span>
                    )}
                  </div>
                  <input
                    id="edit-asset-price"
                    type="text"
                    inputMode="decimal"
                    required
                    autoComplete="off"
                    value={editForm.price}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        price: sanitizeDecimalPriceInput(e.target.value),
                      })
                    }
                    placeholder="Contoh: 150000 atau 15.50"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs text-neutral-300">Versi Blender</label>
                  <input
                    type="text"
                    required
                    value={editForm.blenderVersion}
                    onChange={(e) => setEditForm({ ...editForm, blenderVersion: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs text-neutral-300">Render Engine</label>
                  <select
                    value={editForm.renderEngine}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        renderEngine: e.target.value as RenderEngineType,
                      })
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#131a15] px-3 py-2 text-xs text-white"
                  >
                    <option value="Both">Cycles &amp; Eevee</option>
                    <option value="Cycles">Cycles</option>
                    <option value="Eevee">Eevee</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs text-neutral-300">Jumlah Poligon</label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.polyCount}
                    onChange={(e) => setEditForm({ ...editForm, polyCount: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs text-neutral-300">Lisensi</label>
                  <select
                    value={editForm.license}
                    onChange={(e) =>
                      setEditForm({ ...editForm, license: e.target.value as LicenseType })
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#131a15] px-3 py-2 text-xs text-white"
                  >
                    <option value="personal">Personal</option>
                    <option value="commercial">Commercial</option>
                    <option value="extended">Extended</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-5 text-xs text-neutral-200">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editForm.isRigged}
                    onChange={(e) => setEditForm({ ...editForm, isRigged: e.target.checked })}
                    className="h-4 w-4 accent-lime-400"
                  />
                  <span>Rigged</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editForm.hasTextures}
                    onChange={(e) => setEditForm({ ...editForm, hasTextures: e.target.checked })}
                    className="h-4 w-4 accent-lime-400"
                  />
                  <span>Tekstur PBR</span>
                </label>
              </div>

              <div>
                <label className="mb-1 block text-xs text-neutral-300">Deskripsi</label>
                <textarea
                  rows={3}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  className={inputClass}
                />
              </div>

              {/* GALERI PREVIEW */}
              <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    Galeri Pratinjau (
                    {editForm.existingPreviews.length + editForm.newPreviewFiles.length}/
                    {MAX_PREVIEW_IMAGES})
                  </span>
                  {editForm.existingPreviews.length + editForm.newPreviewFiles.length <
                    MAX_PREVIEW_IMAGES && (
                    <label className="cursor-pointer rounded-lg border border-lime-400/40 px-2.5 py-1 text-[11px] text-lime-300 hover:bg-lime-400/15">
                      + Tambah Sudut
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleAddNewPreviews}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {editForm.existingPreviews.map((url, idx) => (
                    <div key={url} className="relative overflow-hidden rounded-xl border border-white/10">
                      <img src={url} alt={`Pratinjau ${idx + 1}`} className="h-20 w-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setEditForm({
                            ...editForm,
                            existingPreviews: editForm.existingPreviews.filter((item) => item !== url),
                            removedPreviews: [...editForm.removedPreviews, url],
                          })
                        }
                        className="absolute right-1 top-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] text-red-300"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  {editForm.newPreviewFiles.map((file, idx) => (
                    <div
                      key={`${file.name}-${idx}`}
                      className="relative overflow-hidden rounded-xl border border-lime-400/40"
                    >
                      <LocalImagePreview
                        file={file}
                        alt={`Sudut baru ${idx + 1}`}
                        className="h-20 w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditForm({
                            ...editForm,
                            newPreviewFiles: editForm.newPreviewFiles.filter((_, i) => i !== idx),
                          })
                        }
                        className="absolute right-1 top-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] text-red-300"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditForm(null);
                    setEditError(null);
                  }}
                  className="rounded-xl border border-white/15 px-4 py-2 text-xs text-neutral-300 hover:bg-white/10"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-lime-400 px-5 py-2 text-xs font-bold text-neutral-950 hover:bg-lime-300 disabled:opacity-60"
                >
                  {busy ? 'Menyimpan...' : 'Simpan & Ajukan Tinjauan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
