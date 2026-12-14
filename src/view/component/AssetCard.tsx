import type { MarketplaceAssetItem } from './types';
import { GlassCard } from './GlassCard';

interface AssetCardProps {
  asset: MarketplaceAssetItem;
  onExplore: (asset: MarketplaceAssetItem) => void;
  onAddToCart: (asset: MarketplaceAssetItem) => void;
  inCart?: boolean;
}

export function AssetCard({
  asset,
  onExplore,
  onAddToCart,
  inCart = false,
}: AssetCardProps) {
  const creatorName =
    asset.profiles?.store_name || asset.profiles?.username || 'Kreator 3DLib';

  return (
    <GlassCard
      hoverable
      className="relative flex flex-col justify-between rounded-[30px] p-6 pt-0"
    >
      <div>
        <button
          type="button"
          onClick={() => onExplore(asset)}
          className="-mt-14 flex w-full justify-center focus:outline-none"
        >
          <img
            src={asset.thumbnail_url}
            alt={asset.title}
            className="h-52 w-52 rounded-2xl object-cover drop-shadow-[0_20px_25px_rgba(0,0,0,0.75)] transition duration-300 hover:scale-105"
          />
        </button>

        <div className="mt-5">
          <div className="flex items-center justify-between text-[11px] font-medium text-lime-400/90">
            <span>{asset.blender_version}</span>
            <span>{asset.render_engine}</span>
          </div>

          <h3
            onClick={() => onExplore(asset)}
            className="mt-1 cursor-pointer text-xl font-semibold text-neutral-100 transition hover:text-lime-300"
          >
            {asset.title}
          </h3>

          <p className="mt-0.5 text-[11px] text-neutral-400">oleh {creatorName}</p>

          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-neutral-400">
            {asset.description ||
              'Berkas .blend lengkap dengan material PBR dan struktur layer terorganisir.'}
          </p>
        </div>
      </div>

      <div className="mt-6 flex items-center justify-between pt-2">
        <span className="text-lg font-semibold text-neutral-100">
          Rp {Number(asset.price).toLocaleString('id-ID')}
        </span>

        <button
          type="button"
          aria-label={`Tambah ${asset.title} ke keranjang`}
          onClick={() => onAddToCart(asset)}
          className={`flex h-10 w-10 items-center justify-center rounded-xl border transition ${
            inCart
              ? 'border-lime-400 bg-lime-400/20 text-lime-300'
              : 'border-white/30 text-neutral-200 hover:border-lime-400 hover:bg-lime-400/15 hover:text-white'
          }`}
        >
          {inCart ? (
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M5 13l4 4L19 7" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M6 7h12l-1 13H7L6 7z" />
              <path d="M9 7V5a3 3 0 016 0v2" />
            </svg>
          )}
        </button>
      </div>
    </GlassCard>
  );
}