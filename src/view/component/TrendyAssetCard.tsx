import type { MarketplaceAssetItem } from './types';
import { GlassCard } from './GlassCard';

interface TrendyAssetCardProps {
  asset: MarketplaceAssetItem;
  imagePosition?: 'left' | 'right';
  onExplore: (asset: MarketplaceAssetItem) => void;
  onAddToCart: (asset: MarketplaceAssetItem) => void;
  inCart?: boolean;
}

export function TrendyAssetCard({
  asset,
  imagePosition = 'left',
  onExplore,
  onAddToCart,
  inCart = false,
}: TrendyAssetCardProps) {
  const isImageRight = imagePosition === 'right';

  return (
    <GlassCard className="relative grid grid-cols-1 items-center gap-8 rounded-[36px] p-8 md:grid-cols-12 md:px-12 md:py-10">
      <div
        className={`flex justify-center md:col-span-5 ${
          isImageRight ? 'order-1 md:order-2' : ''
        }`}
      >
        <img
          src={asset.thumbnail_url}
          alt={asset.title}
          onClick={() => onExplore(asset)}
          className="-mt-16 h-64 w-64 cursor-pointer rounded-3xl object-cover drop-shadow-[0_25px_30px_rgba(0,0,0,0.8)] transition duration-300 hover:scale-105 md:-my-14 md:h-72 md:w-72"
        />
      </div>

      <div className={`md:col-span-7 ${isImageRight ? 'order-2 md:order-1' : ''}`}>
        <span className="text-xs font-medium text-lime-400">
          {asset.blender_version} • {asset.render_engine}
        </span>

        <h3 className="mt-1 text-2xl font-bold text-white sm:text-3xl">
          {asset.title}
        </h3>

        <p className="mt-3 max-w-xl text-sm leading-relaxed text-neutral-300">
          {asset.description ||
            'Model tiga dimensi siap produksi dengan topologi bersih, material PBR, dan pencahayaan studio.'}
        </p>

        <p className="mt-4 text-2xl font-bold text-white">
          Rp {Number(asset.price).toLocaleString('id-ID')}
        </p>

        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={() => onExplore(asset)}
            className="rounded-xl border border-white/35 px-7 py-2.5 text-sm font-medium text-white transition hover:border-lime-400 hover:bg-lime-400/15"
          >
            Explore
          </button>

          <button
            type="button"
            aria-label={`Beli ${asset.title}`}
            onClick={() => onAddToCart(asset)}
            className={`flex h-10 w-10 items-center justify-center rounded-xl border transition ${
              inCart
                ? 'border-lime-400 bg-lime-400/20 text-lime-300'
                : 'border-white/35 text-white hover:border-lime-400 hover:bg-lime-400/15'
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M6 7h12l-1 13H7L6 7z" />
              <path d="M9 7V5a3 3 0 016 0v2" />
            </svg>
          </button>
        </div>
      </div>
    </GlassCard>
  );
}