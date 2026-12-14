import type { MarketplaceAssetItem } from './types';

interface AssetDetailModalProps {
  asset: MarketplaceAssetItem | null;
  onClose: () => void;
  onAddToCart: (asset: MarketplaceAssetItem) => void;
}

export function AssetDetailModal({
  asset,
  onClose,
  onAddToCart,
}: AssetDetailModalProps) {
  if (!asset) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="glass-panel relative w-full max-w-2xl rounded-3xl p-6 sm:p-8">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-5 top-5 rounded-full border border-white/20 px-3 py-1 text-xs text-neutral-300 hover:bg-white/10 hover:text-white"
        >
          Tutup
        </button>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <img
              src={asset.thumbnail_url}
              alt={asset.title}
              className="h-56 w-full rounded-2xl object-cover"
            />
          </div>

          <div className="sm:col-span-7">
            <span className="rounded-full bg-lime-400/15 px-3 py-1 text-xs font-medium text-lime-300">
              {asset.categories?.name ?? '3D Model'}
            </span>
            <h3 className="mt-2 text-2xl font-bold text-white">{asset.title}</h3>
            <p className="mt-1 text-xs text-neutral-400">
              Kreator: {asset.profiles?.store_name || asset.profiles?.username || 'Studio 3DLib'}
            </p>

            <p className="mt-3 text-sm leading-relaxed text-neutral-300">
              {asset.description || 'Berkas sumber Blender siap pakai untuk proyek visual Anda.'}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-black/25 p-3 text-xs text-neutral-300">
              <div>
                <span className="text-neutral-500">Versi Blender:</span>{' '}
                <strong className="text-white">{asset.blender_version}</strong>
              </div>
              <div>
                <span className="text-neutral-500">Render Engine:</span>{' '}
                <strong className="text-white">{asset.render_engine}</strong>
              </div>
              <div>
                <span className="text-neutral-500">Rigged:</span>{' '}
                <strong className="text-white">{asset.is_rigged ? 'Ya' : 'Tidak'}</strong>
              </div>
              <div>
                <span className="text-neutral-500">Lisensi:</span>{' '}
                <strong className="capitalize text-white">{asset.license}</strong>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between">
              <span className="text-2xl font-bold text-white">
                Rp {Number(asset.price).toLocaleString('id-ID')}
              </span>
              <button
                type="button"
                onClick={() => {
                  onAddToCart(asset);
                  onClose();
                }}
                className="rounded-xl bg-lime-400 px-6 py-2.5 text-sm font-bold text-neutral-950 transition hover:bg-lime-300"
              >
                Tambah ke Keranjang
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}