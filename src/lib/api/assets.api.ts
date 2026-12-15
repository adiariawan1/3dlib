import { supabase } from '../supabase/client';
import type {
  AssetRow,
  CategoryRow,
  Database,
  LicenseType,
  RenderEngineType,
} from '../../types/database.types';

export interface AssetFilter {
  categoryId?: number;
  search?: string;
}

export interface CreateAssetInput {
  sellerId: string;
  categoryId: number | null;
  title: string;
  description?: string;
  price: number;
  blenderVersion: string;
  renderEngine?: RenderEngineType;
  polyCount?: number | null;
  isRigged?: boolean;
  hasTextures?: boolean;
  license?: LicenseType;
  thumbnailFile: File;
  blendFile: File;
  previewFiles?: File[];
}

export interface UpdateAssetInput {
  category_id?: number | null;
  title?: string;
  description?: string | null;
  price?: number;
  blender_version?: string;
  render_engine?: RenderEngineType;
  poly_count?: number | null;
  is_rigged?: boolean;
  has_textures?: boolean;
  license?: LicenseType;
  preview_images?: string[];
}

type AssetUpdatePayload = Database['public']['Tables']['assets']['Update'];

const THUMBNAIL_BUCKET = 'thumbnails';
const ASSET_FILE_BUCKET = 'asset-files';
const MAX_TITLE_LENGTH = 150;
const MAX_DESCRIPTION_LENGTH = 5000;
const MAX_BLENDER_VERSION_LENGTH = 50;
const MAX_PREVIEW_FILES = 8;
const MAX_IMAGE_FILE_BYTES = 15 * 1024 * 1024;
const MAX_ASSET_FILE_BYTES = 250 * 1024 * 1024;
const ALLOWED_ASSET_EXTENSIONS = ['.blend', '.zip', '.rar', '.7z'];
const ALLOWED_RENDER_ENGINES: RenderEngineType[] = ['Cycles', 'EEVEE', 'Both'];
const ALLOWED_LICENSES: LicenseType[] = ['personal', 'commercial'];

async function requireAuthenticatedUserId(expectedUserId: string): Promise<string> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new Error('Sesi autentikasi tidak valid. Silakan masuk kembali.');
  }

  if (expectedUserId.trim() !== user.id) {
    throw new Error('Anda tidak memiliki izin mengelola aset milik akun lain.');
  }

  return user.id;
}

function sanitizeFileName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9.\-_]+/g, '-');
}

function validateImageFile(file: File, label: string): void {
  if (!file || file.size <= 0) {
    throw new Error(`${label} tidak boleh kosong.`);
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    throw new Error(`${label} melebihi batas ukuran 15 MB.`);
  }
  const hasImageMime = file.type.startsWith('image/');
  const hasImageExt = /\.(png|jpe?g|webp|avif|gif)$/i.test(file.name);
  if (!hasImageMime && !hasImageExt) {
    throw new Error(`${label} harus berupa berkas gambar (PNG, JPG, WEBP).`);
  }
}

function validateAssetArchiveFile(file: File): void {
  if (!file || file.size <= 0) {
    throw new Error('Berkas 3D utama tidak boleh kosong.');
  }
  if (file.size > MAX_ASSET_FILE_BYTES) {
    throw new Error('Ukuran berkas 3D melebihi batas maksimum 250 MB.');
  }
  const lowerName = file.name.toLowerCase();
  const hasAllowedExtension = ALLOWED_ASSET_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext)
  );
  if (!hasAllowedExtension) {
    throw new Error('Format berkas 3D wajib .blend, .zip, .rar, atau .7z.');
  }
}

function validateTitle(title: string): string {
  const clean = title.trim();
  if (clean.length < 3 || clean.length > MAX_TITLE_LENGTH) {
    throw new Error(`Judul aset harus terdiri dari 3 hingga ${MAX_TITLE_LENGTH} karakter.`);
  }
  return clean;
}

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function validatePrice(price: number): number {
  if (!Number.isFinite(price) || price < 0) {
    throw new Error('Harga aset harus berupa angka valid minimal 0.');
  }
  return roundCurrency(price);
}

function validateBlenderVersion(version: string): string {
  const clean = version.trim();
  if (!clean || clean.length > MAX_BLENDER_VERSION_LENGTH) {
    throw new Error(`Versi Blender wajib diisi (maksimal ${MAX_BLENDER_VERSION_LENGTH} karakter).`);
  }
  return clean;
}

function validatePolyCount(polyCount: number | null | undefined): number | null {
  if (polyCount === null || polyCount === undefined) return null;
  if (!Number.isFinite(polyCount) || polyCount < 0) {
    throw new Error('Jumlah poligon harus berupa angka bulat tidak negatif.');
  }
  return Math.round(polyCount);
}

function validateCategoryId(categoryId: number | null | undefined): number | null {
  if (categoryId === null || categoryId === undefined) return null;
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    throw new Error('Kategori aset tidak valid.');
  }
  return categoryId;
}

function validateRenderEngine(engine: RenderEngineType): RenderEngineType {
  if (!ALLOWED_RENDER_ENGINES.includes(engine)) {
    throw new Error('Pilihan mesin render tidak valid.');
  }
  return engine;
}

function validateLicense(license: LicenseType): LicenseType {
  if (!ALLOWED_LICENSES.includes(license)) {
    throw new Error('Pilihan lisensi tidak valid.');
  }
  return license;
}

function extractThumbnailPath(publicUrl: string): string | null {
  const marker = `/storage/v1/object/public/${THUMBNAIL_BUCKET}/`;
  const index = publicUrl.indexOf(marker);
  if (index === -1) return null;
  const decoded = decodeURIComponent(publicUrl.slice(index + marker.length));
  if (!decoded || decoded.includes('..') || decoded.startsWith('/')) return null;
  return decoded;
}

async function uploadPublicImage(path: string, file: File, label: string): Promise<string> {
  const { error } = await supabase.storage.from(THUMBNAIL_BUCKET).upload(path, file);
  if (error) throw new Error(`${label}. Silakan coba lagi.`);
  const { data } = supabase.storage.from(THUMBNAIL_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export async function uploadPreviewImages(sellerId: string, files: File[]): Promise<string[]> {
  const verifiedSellerId = await requireAuthenticatedUserId(sellerId);
  if (files.length === 0) return [];
  if (files.length > MAX_PREVIEW_FILES) {
    throw new Error(`Maksimal ${MAX_PREVIEW_FILES} gambar pratinjau yang dapat diunggah.`);
  }

  files.forEach((file, index) => validateImageFile(file, `Gambar pratinjau #${index + 1}`));

  const timestamp = Date.now();
  return Promise.all(
    files.map((file, index) =>
      uploadPublicImage(
        `${verifiedSellerId}/previews/${timestamp}-${index}-${sanitizeFileName(file.name)}`,
        file,
        `Gagal mengunggah gambar pratinjau #${index + 1}`
      )
    )
  );
}

export async function removePublicImages(
  publicUrls: string[],
  ownerId?: string
): Promise<void> {
  const paths = publicUrls
    .map(extractThumbnailPath)
    .filter((path): path is string => {
      if (path === null) return false;
      if (ownerId && !path.startsWith(`${ownerId}/`)) return false;
      return true;
    });
  if (paths.length === 0) return;
  await supabase.storage.from(THUMBNAIL_BUCKET).remove(paths);
}

export async function fetchCategories(): Promise<CategoryRow[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .order('name', { ascending: true });

  if (error) throw new Error('Gagal memuat daftar kategori.');
  return data;
}

export async function fetchApprovedAssets(filter?: AssetFilter) {
  let query = supabase
    .from('assets')
    .select(`
      id, seller_id, title, slug, description, price, thumbnail_url, preview_images,
      blender_version, render_engine, poly_count, is_rigged, has_textures, license, created_at,
      categories ( id, name, slug ),
      profiles!assets_seller_id_fkey ( id, username, store_name, avatar_url )
    `)
    .eq('status', 'published')
    .order('created_at', { ascending: false });

  if (filter?.categoryId && Number.isInteger(filter.categoryId) && filter.categoryId > 0) {
    query = query.eq('category_id', filter.categoryId);
  }

  const cleanSearch = filter?.search?.trim().slice(0, 120) ?? '';
  if (cleanSearch !== '') {
    query = query.ilike('title', `%${cleanSearch}%`);
  }

  const { data, error } = await query;
  if (error) throw new Error('Gagal memuat katalog aset 3D.');
  return data;
}

export async function fetchAssetBySlug(slug: string) {
  const cleanSlug = slug.trim();
  if (!cleanSlug) {
    throw new Error('Alamat aset tidak valid.');
  }

  const { data, error } = await supabase
    .from('assets')
    .select(`
      *,
      categories ( id, name, slug ),
      profiles!assets_seller_id_fkey ( id, username, store_name, avatar_url, bio )
    `)
    .eq('slug', cleanSlug)
    .single();

  if (error) throw new Error('Aset 3D tidak ditemukan.');
  return data;
}

export async function fetchSellerAssets(sellerId: string): Promise<AssetRow[]> {
  const { data, error } = await supabase
    .from('assets')
    .select('*')
    .eq('seller_id', sellerId)
    .order('created_at', { ascending: false });

  if (error) throw new Error('Gagal memuat daftar aset studio Anda.');
  return data;
}

export async function createSellerAsset(input: CreateAssetInput): Promise<AssetRow> {
  const verifiedSellerId = await requireAuthenticatedUserId(input.sellerId);
  const cleanTitle = validateTitle(input.title);
  const cleanPrice = validatePrice(input.price);
  const cleanBlenderVersion = validateBlenderVersion(input.blenderVersion);
  const cleanCategoryId = validateCategoryId(input.categoryId);
  const cleanPolyCount = validatePolyCount(input.polyCount);
  const cleanRenderEngine = validateRenderEngine(input.renderEngine ?? 'Both');
  const cleanLicense = validateLicense(input.license ?? 'personal');
  const cleanDescription = input.description?.trim().slice(0, MAX_DESCRIPTION_LENGTH) || null;

  validateImageFile(input.thumbnailFile, 'Thumbnail utama');
  validateAssetArchiveFile(input.blendFile);

  if ((input.previewFiles?.length ?? 0) > MAX_PREVIEW_FILES) {
    throw new Error(`Maksimal ${MAX_PREVIEW_FILES} gambar pratinjau yang diperbolehkan.`);
  }

  const timestamp = Date.now();
  const cleanSlug = cleanTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const slug = `${cleanSlug || 'asset'}-${timestamp}`;

  const thumbnailUrl = await uploadPublicImage(
    `${verifiedSellerId}/${timestamp}-${sanitizeFileName(input.thumbnailFile.name)}`,
    input.thumbnailFile,
    'Gagal mengunggah thumbnail utama'
  );

  const previewUrls = input.previewFiles?.length
    ? await uploadPreviewImages(verifiedSellerId, input.previewFiles)
    : [];

  const assetPath = `${verifiedSellerId}/${timestamp}-${sanitizeFileName(input.blendFile.name)}`;
  const { error: assetError } = await supabase.storage
    .from(ASSET_FILE_BUCKET)
    .upload(assetPath, input.blendFile);

  if (assetError) {
    await removePublicImages([thumbnailUrl, ...previewUrls], verifiedSellerId);
    throw new Error('Gagal mengunggah berkas 3D. Silakan coba lagi.');
  }

  const { data: newAsset, error: dbError } = await supabase
    .from('assets')
    .insert({
      seller_id: verifiedSellerId,
      category_id: cleanCategoryId,
      title: cleanTitle,
      slug,
      description: cleanDescription,
      price: cleanPrice,
      thumbnail_url: thumbnailUrl,
      preview_images: previewUrls,
      file_path: assetPath,
      file_size_bytes: input.blendFile.size,
      blender_version: cleanBlenderVersion,
      render_engine: cleanRenderEngine,
      poly_count: cleanPolyCount,
      is_rigged: Boolean(input.isRigged ?? false),
      has_textures: Boolean(input.hasTextures ?? true),
      license: cleanLicense,
      status: 'pending_review',
      rejection_reason: null,
      reviewed_by: null,
    })
    .select()
    .single();

  if (dbError) {
    await supabase.storage.from(ASSET_FILE_BUCKET).remove([assetPath]);
    await removePublicImages([thumbnailUrl, ...previewUrls], verifiedSellerId);
    throw new Error('Gagal menyimpan data aset. Pastikan akun Anda memiliki izin kreator.');
  }
  return newAsset;
}

export async function updateSellerAsset(
  assetId: string,
  sellerId: string,
  updates: UpdateAssetInput
): Promise<AssetRow> {
  const verifiedSellerId = await requireAuthenticatedUserId(sellerId);
  const cleanAssetId = assetId.trim();
  if (!cleanAssetId) {
    throw new Error('ID aset tidak valid.');
  }

  // Hanya kolom yang diizinkan untuk kreator yang diteruskan (cegah mass-assignment status/reviewed_by)
  const sanitizedPayload: AssetUpdatePayload = {
    status: 'pending_review',
    rejection_reason: null,
    reviewed_by: null,
    updated_at: new Date().toISOString(),
  };

  if (updates.title !== undefined) {
    sanitizedPayload.title = validateTitle(updates.title);
  }
  if (updates.category_id !== undefined) {
    sanitizedPayload.category_id = validateCategoryId(updates.category_id);
  }
  if (updates.description !== undefined) {
    sanitizedPayload.description =
      updates.description === null
        ? null
        : updates.description.trim().slice(0, MAX_DESCRIPTION_LENGTH) || null;
  }
  if (updates.price !== undefined) {
    sanitizedPayload.price = validatePrice(updates.price);
  }
  if (updates.blender_version !== undefined) {
    sanitizedPayload.blender_version = validateBlenderVersion(updates.blender_version);
  }
  if (updates.render_engine !== undefined) {
    sanitizedPayload.render_engine = validateRenderEngine(updates.render_engine);
  }
  if (updates.poly_count !== undefined) {
    sanitizedPayload.poly_count = validatePolyCount(updates.poly_count);
  }
  if (updates.is_rigged !== undefined) {
    sanitizedPayload.is_rigged = Boolean(updates.is_rigged);
  }
  if (updates.has_textures !== undefined) {
    sanitizedPayload.has_textures = Boolean(updates.has_textures);
  }
  if (updates.license !== undefined) {
    sanitizedPayload.license = validateLicense(updates.license);
  }
  if (updates.preview_images !== undefined) {
    if (!Array.isArray(updates.preview_images) || updates.preview_images.length > MAX_PREVIEW_FILES) {
      throw new Error(`Daftar pratinjau maksimal berisi ${MAX_PREVIEW_FILES} gambar.`);
    }
    const validUrls = updates.preview_images
      .map((url) => url.trim())
      .filter((url) => /^https?:\/\//i.test(url));
    sanitizedPayload.preview_images = validUrls;
  }

  const { data, error } = await supabase
    .from('assets')
    .update(sanitizedPayload)
    .eq('id', cleanAssetId)
    .eq('seller_id', verifiedSellerId)
    .select()
    .single();

  if (error) {
    throw new Error('Gagal memperbarui data aset. Silakan coba lagi.');
  }
  return data;
}

export async function deleteSellerAsset(
  assetId: string,
  sellerId: string,
  filePath: string,
  publicImageUrls: string[] = []
): Promise<void> {
  const verifiedSellerId = await requireAuthenticatedUserId(sellerId);
  const cleanAssetId = assetId.trim();
  if (!cleanAssetId) {
    throw new Error('ID aset tidak valid.');
  }

  const { data: deletedAsset, error } = await supabase
    .from('assets')
    .delete()
    .eq('id', cleanAssetId)
    .eq('seller_id', verifiedSellerId)
    .select('id, file_path')
    .maybeSingle();

  if (error) {
    throw new Error('Gagal menghapus aset. Aset yang sudah memiliki transaksi tidak dapat dihapus.');
  }
  if (!deletedAsset) {
    throw new Error('Aset tidak ditemukan atau Anda tidak memiliki izin untuk menghapusnya.');
  }

  const targetPath = (deletedAsset.file_path || filePath).trim();
  if (
    targetPath &&
    targetPath.startsWith(`${verifiedSellerId}/`) &&
    !targetPath.includes('..')
  ) {
    await supabase.storage.from(ASSET_FILE_BUCKET).remove([targetPath]);
  }
  await removePublicImages(publicImageUrls, verifiedSellerId);
}
