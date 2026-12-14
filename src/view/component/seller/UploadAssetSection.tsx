import { useState, type ChangeEvent, type FormEvent } from 'react';
import { createSellerAsset } from '../../../lib/api/assets.api';
import { formatBytes, formatRupiah, getErrorMessage } from '../../../lib/format';
import type {
  CategoryRow,
  LicenseType,
  RenderEngineType,
} from '../../../types/database.types';
import { MAX_PREVIEW_IMAGES } from '../constants';
import { GlassCard } from '../GlassCard';
import { LocalImagePreview } from '../LocalImagePreview';

interface UploadAssetSectionProps {
  sellerId: string;
  categories: CategoryRow[];
  onUploaded: () => void;
}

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

const inputClass =
  'w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-lime-400';

const selectClass =
  'w-full rounded-xl border border-white/15 bg-[#131a15] px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-lime-400';

export function UploadAssetSection({
  sellerId,
  categories,
  onUploaded,
}: UploadAssetSectionProps) {
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('');
  const [blenderVersion, setBlenderVersion] = useState('Blender 4.2');
  const [renderEngine, setRenderEngine] = useState<RenderEngineType>('Cycles');
  const [polyCount, setPolyCount] = useState('');
  const [license, setLicense] = useState<LicenseType>('personal');
  const [isRigged, setIsRigged] = useState(false);
  const [hasTextures, setHasTextures] = useState(true);
  const [description, setDescription] = useState('');

  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [previewFiles, setPreviewFiles] = useState<File[]>([]);
  const [blendFile, setBlendFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleAddPreviewFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    if (picked.length === 0) return;

    setPreviewFiles((prev) => {
      const remaining = Math.max(0, MAX_PREVIEW_IMAGES - prev.length);
      return [...prev, ...picked.slice(0, remaining)];
    });
    event.target.value = '';
  };

  const movePreview = (index: number, direction: -1 | 1) => {
    setPreviewFiles((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const removePreview = (index: number) => {
    setPreviewFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);

    if (!thumbnailFile) {
      setFeedback({ type: 'error', text: 'Thumbnail sampul utama wajib dipilih.' });
      return;
    }
    if (!blendFile) {
      setFeedback({ type: 'error', text: 'Berkas sumber .blend atau .zip wajib dipilih.' });
      return;
    }

    const numericPrice = parseDecimalPrice(price);
    if (numericPrice === null) {
      setFeedback({
        type: 'error',
        text: 'Harga aset harus berupa angka valid minimal 0 (gunakan titik untuk desimal, mis. 150000 atau 15.50).',
      });
      return;
    }

    const parsedPoly = polyCount.trim() === '' ? null : Number(polyCount);
    if (parsedPoly !== null && (!Number.isFinite(parsedPoly) || parsedPoly < 0)) {
      setFeedback({ type: 'error', text: 'Jumlah poligon harus berupa angka valid.' });
      return;
    }

    setSubmitting(true);
    try {
      await createSellerAsset({
        sellerId,
        categoryId: categoryId ? Number(categoryId) : null,
        title: title.trim(),
        description: description.trim() || undefined,
        price: numericPrice,
        blenderVersion: blenderVersion.trim(),
        renderEngine,
        polyCount: parsedPoly,
        isRigged,
        hasTextures,
        license,
        thumbnailFile,
        blendFile,
        previewFiles,
      });

      setTitle('');
      setCategoryId('');
      setPrice('');
      setPolyCount('');
      setDescription('');
      setIsRigged(false);
      setHasTextures(true);
      setThumbnailFile(null);
      setPreviewFiles([]);
      setBlendFile(null);

      setFeedback({
        type: 'success',
        text: 'Aset 3D dan galeri pratinjau berhasil diunggah. Status kini Menunggu Tinjauan admin.',
      });
      onUploaded();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal mengunggah aset 3D ke Supabase.'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const parsedPricePreview = parseDecimalPrice(price);

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <GlassCard className="rounded-[28px] p-6 sm:p-8">
        <div className="border-b border-white/10 pb-4">
          <h2 className="text-xl font-bold text-white">Unggah Aset Blender Baru</h2>
          <p className="mt-1 text-xs text-neutral-400">
            Lengkapi spesifikasi teknis Blender, thumbnail utama, galeri render multi-sudut, dan berkas sumber.
          </p>
        </div>

        {feedback && (
          <div
            className={`mt-5 rounded-2xl border p-4 text-xs ${
              feedback.type === 'success'
                ? 'border-lime-400/35 bg-lime-400/10 text-lime-200'
                : 'border-red-400/35 bg-red-500/10 text-red-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* INFORMASI UTAMA */}
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-neutral-300">
              Judul Aset 3D <span className="text-lime-400">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Cybernetic Mecha Rigged v2"
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-300">Kategori</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className={selectClass}
            >
              <option value="">
                {categories.length === 0
                  ? 'Kategori belum tersedia di basis data'
                  : 'Pilih kategori aset 3D'}
              </option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
            {categories.length === 0 && (
              <p className="mt-1 text-[11px] text-amber-300/90">
                Tabel categories masih kosong — jalankan skrip SQL setup di Supabase SQL Editor untuk mengisi 16 kategori 3D.
              </p>
            )}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="upload-asset-price" className="text-xs font-medium text-neutral-300">
                Harga (IDR) <span className="text-lime-400">*</span>
              </label>
              {parsedPricePreview !== null && (
                <span className="font-mono text-[11px] text-lime-300">
                  {formatRupiah(parsedPricePreview)}
                </span>
              )}
            </div>
            <input
              id="upload-asset-price"
              type="text"
              inputMode="decimal"
              required
              autoComplete="off"
              value={price}
              onChange={(e) => setPrice(sanitizeDecimalPriceInput(e.target.value))}
              placeholder="Contoh: 150000 atau 15.50"
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-300">
              Versi Blender <span className="text-lime-400">*</span>
            </label>
            <input
              type="text"
              required
              value={blenderVersion}
              onChange={(e) => setBlenderVersion(e.target.value)}
              placeholder="Blender 4.2"
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-300">
              Render Engine
            </label>
            <select
              value={renderEngine}
              onChange={(e) => setRenderEngine(e.target.value as RenderEngineType)}
              className={selectClass}
            >
              <option value="Both">Cycles &amp; Eevee</option>
              <option value="Cycles">Cycles</option>
              <option value="Eevee">Eevee</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-300">
              Jumlah Poligon (Triangles / Faces)
            </label>
            <input
              type="number"
              min={0}
              value={polyCount}
              onChange={(e) => setPolyCount(e.target.value)}
              placeholder="Contoh: 48500"
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-300">Lisensi</label>
            <select
              value={license}
              onChange={(e) => setLicense(e.target.value as LicenseType)}
              className={selectClass}
            >
              <option value="personal">Personal</option>
              <option value="commercial">Commercial</option>
              <option value="extended">Extended</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1 md:col-span-2">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-neutral-200">
              <input
                type="checkbox"
                checked={isRigged}
                onChange={(e) => setIsRigged(e.target.checked)}
                className="h-4 w-4 rounded border-white/25 accent-lime-400"
              />
              <span>Model sudah memiliki Rig (Armature)</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-neutral-200">
              <input
                type="checkbox"
                checked={hasTextures}
                onChange={(e) => setHasTextures(e.target.checked)}
                className="h-4 w-4 rounded border-white/25 accent-lime-400"
              />
              <span>Termasuk Tekstur PBR &amp; UV Map</span>
            </label>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-neutral-300">
              Deskripsi Teknis &amp; Catatan Produksi
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Jelaskan struktur topologi (quad-based), resolusi tekstur, koleksi layer, dan pencahayaan scene..."
              className={inputClass}
            />
          </div>
        </div>
      </GlassCard>

      {/* THUMBNAIL UTAMA + BERKAS SUMBER */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <GlassCard className="rounded-[28px] p-6">
          <h3 className="text-sm font-bold text-white">
            Thumbnail Utama <span className="text-lime-400">*</span>
          </h3>
          <p className="mt-1 text-xs text-neutral-400">
            Ditampilkan sebagai sampul kartu katalog di halaman utama.
          </p>

          <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/25 bg-black/25 p-5 text-center transition hover:border-lime-400/50">
            {thumbnailFile ? (
              <div className="w-full space-y-3">
                <LocalImagePreview
                  file={thumbnailFile}
                  alt="Pratinjau thumbnail utama"
                  className="mx-auto h-44 w-full rounded-xl object-cover"
                />
                <p className="truncate text-xs text-lime-300">
                  {thumbnailFile.name} ({formatBytes(thumbnailFile.size)})
                </p>
              </div>
            ) : (
              <div className="py-6">
                <p className="text-xs font-medium text-neutral-200">
                  Klik untuk pilih gambar render utama
                </p>
                <p className="mt-1 text-[11px] text-neutral-500">PNG, JPG, atau WebP</p>
              </div>
            )}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setThumbnailFile(e.target.files?.[0] ?? null)}
              className="hidden"
            />
          </label>
        </GlassCard>

        <GlassCard className="rounded-[28px] p-6">
          <h3 className="text-sm font-bold text-white">
            Berkas Sumber Blender <span className="text-lime-400">*</span>
          </h3>
          <p className="mt-1 text-xs text-neutral-400">
            Disimpan privat di bucket <code className="text-lime-300">asset-files</code> dan hanya bisa diunduh pembeli berstatus lunas.
          </p>

          <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-white/25 bg-black/25 p-5 text-center transition hover:border-lime-400/50">
            {blendFile ? (
              <div className="py-10">
                <span className="inline-block rounded-full bg-lime-400/15 px-3 py-1 text-xs font-semibold text-lime-300">
                  Berkas Siap Diunggah
                </span>
                <p className="mt-3 break-all text-sm font-semibold text-white">{blendFile.name}</p>
                <p className="mt-1 text-xs text-neutral-400">
                  Ukuran: {formatBytes(blendFile.size)}
                </p>
              </div>
            ) : (
              <div className="py-10">
                <p className="text-xs font-medium text-neutral-200">
                  Klik untuk pilih berkas .blend / .zip / .rar
                </p>
                <p className="mt-1 text-[11px] text-neutral-500">
                  Sertakan tekstur yang sudah dipacking bila diperlukan
                </p>
              </div>
            )}
            <input
              type="file"
              accept=".blend,.zip,.rar,.7z"
              onChange={(e) => setBlendFile(e.target.files?.[0] ?? null)}
              className="hidden"
            />
          </label>
        </GlassCard>
      </div>

      {/* GALERI PREVIEW MULTI-SUDUT */}
      <GlassCard className="rounded-[28px] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white">
              Galeri Preview Multi-Sudut ({previewFiles.length}/{MAX_PREVIEW_IMAGES})
            </h3>
            <p className="mt-0.5 text-xs text-neutral-400">
              Tambahkan render depan, samping, belakang, wireframe, atau clay render agar pembeli yakin dengan topologi aset.
            </p>
          </div>
          {previewFiles.length < MAX_PREVIEW_IMAGES && (
            <label className="cursor-pointer rounded-xl border border-lime-400/40 bg-lime-400/10 px-4 py-2 text-xs font-semibold text-lime-300 transition hover:bg-lime-400/20">
              + Tambah Gambar Sudut
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleAddPreviewFiles}
                className="hidden"
              />
            </label>
          )}
        </div>

        {previewFiles.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-white/15 bg-black/20 p-6 text-center text-xs text-neutral-400">
            Belum ada gambar sudut tambahan. Opsional, tetapi sangat disarankan untuk menampilkan wireframe &amp; detail material.
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {previewFiles.map((file, index) => (
              <div
                key={`${file.name}-${file.size}-${index}`}
                className="group overflow-hidden rounded-2xl border border-white/10 bg-black/30"
              >
                <div className="relative h-32">
                  <LocalImagePreview
                    file={file}
                    alt={`Sudut pratinjau ${index + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute left-2 top-2 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-lime-300">
                    Sudut #{index + 1}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1 p-2 text-[11px]">
                  <div className="flex gap-1">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => movePreview(index, -1)}
                      aria-label="Geser ke kiri"
                      className="rounded-lg border border-white/15 px-2 py-1 text-neutral-300 hover:bg-white/10 disabled:opacity-30"
                    >
                      &larr;
                    </button>
                    <button
                      type="button"
                      disabled={index === previewFiles.length - 1}
                      onClick={() => movePreview(index, 1)}
                      aria-label="Geser ke kanan"
                      className="rounded-lg border border-white/15 px-2 py-1 text-neutral-300 hover:bg-white/10 disabled:opacity-30"
                    >
                      &rarr;
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => removePreview(index)}
                    className="rounded-lg px-2 py-1 text-red-300 hover:bg-red-500/15"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-2xl bg-lime-400 px-8 py-3.5 text-sm font-bold text-neutral-950 transition hover:bg-lime-300 disabled:opacity-60"
        >
          {submitting ? 'Mengunggah Aset & Galeri...' : 'Publikasikan ke Moderasi Admin'}
        </button>
      </div>
    </form>
  );
}
