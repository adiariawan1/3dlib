import type {
  AssetStatus,
  LedgerEntryType,
  PayoutStatus,
  UserRole,
} from '../../types/database.types';
import type { SellerStudioSection } from './types';

export type ActiveRoleKey = 'guest' | UserRole;

export interface RoleUiMeta {
  role: ActiveRoleKey;
  label: string;
  shortLabel: string;
  tagline: string;
  summary: string;
  capabilities: string[];
  boundaryNote: string;
  badgeClass: string;
  dotClass: string;
  surfaceClass: string;
  borderClass: string;
  accentTextClass: string;
  primaryButtonClass: string;
  pillBorderClass: string;
}

export const ROLE_UI_META: Record<ActiveRoleKey, RoleUiMeta> = {
  guest: {
    role: 'guest',
    label: 'Pengunjung',
    shortLabel: 'Tamu',
    tagline: 'Jelajahi katalog 3D Blender & simpan keranjang lokal',
    summary:
      'Anda menelusuri katalog sebagai Pengunjung. Keranjang belanja tersimpan lokal di peramban — masuk atau daftar sebagai Pembeli untuk checkout & unduh .blend, atau sebagai Kreator untuk menjual model 3D Anda.',
    capabilities: [
      'Telusuri seluruh aset 3D berstatus published di semua kategori',
      'Simpan aset pilihan ke keranjang lokal sebelum masuk akun',
      'Daftar gratis sebagai Pembeli atau Kreator Studio',
    ],
    boundaryNote:
      'Checkout simulasi, tautan unduhan Signed URL, dan Studio Kreator memerlukan akun terdaftar.',
    badgeClass: 'border border-slate-400/35 bg-slate-400/12 text-slate-200',
    dotClass: 'bg-slate-300',
    surfaceClass: 'border-slate-400/20 bg-[#101612]/95',
    borderClass: 'border-slate-400/25',
    accentTextClass: 'text-slate-200',
    primaryButtonClass: 'bg-white text-neutral-950 hover:bg-neutral-200',
    pillBorderClass: 'border-white/15 hover:border-slate-300/50',
  },
  buyer: {
    role: 'buyer',
    label: 'Pembeli',
    shortLabel: 'Pembeli',
    tagline: 'Checkout simulasi, unduhan .blend 60 detik & ulasan terverifikasi',
    summary:
      'Mode Pembeli aktif. Selesaikan pembayaran simulasi dari keranjang untuk membuka unduhan berkas .blend aman via Signed URL (60 detik) dan kirim ulasan terverifikasi dari Pustaka Saya.',
    capabilities: [
      'Checkout simulasi instan (QRIS, Virtual Account, E-Wallet)',
      'Unduh berkas .blend privat dengan Signed URL berdurasi 60 detik',
      'Tulis & perbarui ulasan pembeli terverifikasi setelah pesanan lunas',
    ],
    boundaryNote:
      'Akun Pembeli berfokus pada pembelian & koleksi pribadi — fitur unggah aset hanya tersedia untuk Kreator Studio.',
    badgeClass: 'border border-sky-400/40 bg-sky-400/15 text-sky-200',
    dotClass: 'bg-sky-400',
    surfaceClass: 'border-sky-400/30 bg-[#0f171b]/95',
    borderClass: 'border-sky-400/30',
    accentTextClass: 'text-sky-300',
    primaryButtonClass: 'bg-sky-400 text-neutral-950 hover:bg-sky-300',
    pillBorderClass: 'border-sky-400/40 hover:border-sky-300/70',
  },
  seller: {
    role: 'seller',
    label: 'Kreator Studio',
    shortLabel: 'Kreator',
    tagline: 'Unggah .blend + galeri multi-sudut, kurasi live, buku besar & payout',
    summary:
      'Mode Kreator Studio aktif. Unggah berkas .blend beserta galeri pratinjau multi-sudut — aset baru masuk status pending_review dan langsung tampil real-time di kategori katalog setelah dipublikasikan Admin (biaya platform 10%).',
    capabilities: [
      'Unggah berkas .blend & hingga 8 pratinjau multi-sudut dari Studio',
      'Alur kurasi transparan (pending_review -> published) tersinkron real-time',
      'Buku besar otomatis (potongan platform 10%, bersih 90%) & pengajuan payout',
    ],
    boundaryNote:
      'Aset baru membutuhkan persetujuan Moderator Admin sebelum tampil ke publik; kreator tidak dapat membeli aset dari studionya sendiri.',
    badgeClass: 'border border-lime-400/40 bg-lime-400/15 text-lime-200',
    dotClass: 'bg-lime-400',
    surfaceClass: 'border-lime-400/30 bg-[#101812]/95',
    borderClass: 'border-lime-400/30',
    accentTextClass: 'text-lime-300',
    primaryButtonClass: 'bg-lime-400 text-neutral-950 hover:bg-lime-300',
    pillBorderClass: 'border-lime-400/40 hover:border-lime-300/70',
  },
  admin: {
    role: 'admin',
    label: 'Moderator Admin',
    shortLabel: 'Admin',
    tagline: 'Moderasi antrean real-time, publikasi kategori & proses payout kreator',
    summary:
      'Mode Moderator Admin aktif. Tinjau antrean aset pending_review untuk memublikasikannya secara real-time ke kategori katalog pembeli serta verifikasi dan lunasi pengajuan pencairan dana kreator.',
    capabilities: [
      'Antrean moderasi real-time untuk menyetujui (published) atau menolak aset',
      'Publikasi aset langsung masuk ke kategori katalog pembeli tanpa muat ulang',
      'Kelola persetujuan & pelunasan pengajuan pencairan dana kreator',
    ],
    boundaryNote:
      'Setiap keputusan publikasi dan pencairan dana langsung tersinkronisasi secara real-time ke seluruh peran.',
    badgeClass: 'border border-amber-400/40 bg-amber-400/15 text-amber-200',
    dotClass: 'bg-amber-400',
    surfaceClass: 'border-amber-400/30 bg-[#17150e]/95',
    borderClass: 'border-amber-400/30',
    accentTextClass: 'text-amber-300',
    primaryButtonClass: 'bg-amber-400 text-neutral-950 hover:bg-amber-300',
    pillBorderClass: 'border-amber-400/45 hover:border-amber-300/75',
  },
};

export function getActiveRoleKey(role?: UserRole | null): ActiveRoleKey {
  if (role === 'buyer' || role === 'seller' || role === 'admin') {
    return role;
  }
  return 'guest';
}

export const CART_STORAGE_KEY = '3dlib_dynamic_cart';

export const MAX_PREVIEW_IMAGES = 8;
export const MAX_REVIEW_TITLE_LENGTH = 120;
export const MAX_REVIEW_COMMENT_LENGTH = 2000;
export const MIN_PAYOUT_AMOUNT = 10000;

export interface StudioSectionMeta {
  id: SellerStudioSection;
  label: string;
  description: string;
}

export const STUDIO_SECTIONS: StudioSectionMeta[] = [
  { id: 'overview', label: 'Ringkasan Statistik', description: 'Performa toko & pendapatan' },
  { id: 'upload', label: 'Upload Aset', description: 'Publikasikan model .blend baru' },
  { id: 'assets', label: 'Kelola Aset', description: 'Edit, pantau status & hapus' },
  { id: 'ledger', label: 'Buku Besar', description: 'Riwayat mutasi saldo' },
  { id: 'payout', label: 'Tarik Saldo', description: 'Ajukan pencairan dana' },
];

export function isStudioSection(value: string | undefined): value is SellerStudioSection {
  return STUDIO_SECTIONS.some((section) => section.id === value);
}

export const ASSET_STATUS_LABEL: Record<AssetStatus, string> = {
  draft: 'Draf',
  pending_review: 'Menunggu Tinjauan',
  published: 'Dipublikasikan',
  rejected: 'Ditolak',
};

export const ASSET_STATUS_STYLE: Record<AssetStatus, string> = {
  draft: 'bg-neutral-400/15 text-neutral-300',
  pending_review: 'bg-amber-400/15 text-amber-300',
  published: 'bg-lime-400/15 text-lime-300',
  rejected: 'bg-red-400/15 text-red-300',
};

export const PAYOUT_STATUS_LABEL: Record<PayoutStatus, string> = {
  pending: 'Menunggu',
  approved: 'Disetujui',
  transferred: 'Ditransfer',
  rejected: 'Ditolak',
};

export const PAYOUT_STATUS_STYLE: Record<PayoutStatus, string> = {
  pending: 'bg-amber-400/15 text-amber-300',
  approved: 'bg-sky-400/15 text-sky-300',
  transferred: 'bg-lime-400/15 text-lime-300',
  rejected: 'bg-red-400/15 text-red-300',
};

export const LEDGER_ENTRY_LABEL: Record<LedgerEntryType, string> = {
  sale_income: 'Penjualan',
  sale: 'Penjualan',
  payout: 'Pencairan',
  refund_deduction: 'Refund',
  refund: 'Refund',
  adjustment: 'Penyesuaian',
};

export interface PaymentMethodOption {
  id: 'qris' | 'va_bca' | 'va_mandiri' | 'ewallet';
  label: string;
  subtitle: string;
  prefix: string;
}

export const PAYMENT_SIMULATION_METHODS: PaymentMethodOption[] = [
  {
    id: 'qris',
    label: 'QRIS Instan',
    subtitle: 'Pindai QR otomatis terverifikasi',
    prefix: 'QRIS',
  },
  {
    id: 'va_bca',
    label: 'BCA Virtual Account',
    subtitle: 'Transfer otomatis via m-BCA / KlikBCA',
    prefix: '88010',
  },
  {
    id: 'va_mandiri',
    label: 'Mandiri Virtual Account',
    subtitle: 'Transfer otomatis via Livin’ by Mandiri',
    prefix: '89012',
  },
  {
    id: 'ewallet',
    label: 'E-Wallet (GoPay / OVO / DANA)',
    subtitle: 'Konfirmasi instan satu klik',
    prefix: 'EWALLET',
  },
];
