import { useState } from 'react';
import type { CategoryRow } from '../../types/database.types';
import type { MarketplaceAssetItem } from './types';
import { GlassCard } from './GlassCard';

interface CollectionShowcaseCardProps {
  categories: CategoryRow[];
  assets: MarketplaceAssetItem[];
  onSelectCategory: (categoryId: number) => void;
}

export function CollectionShowcaseCard({
  categories,
  assets,
  onSelectCategory,
}: CollectionShowcaseCardProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  const dynamicSlides = categories
    .map((category) => {
      const categoryAssets = assets.filter(
        (asset) => asset.categories?.id === category.id
      );
      const coverAsset = categoryAssets[0];
      if (!coverAsset) return null;

      return {
        category,
        count: categoryAssets.length,
        coverAsset,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (dynamicSlides.length === 0) return null;

  const safeIndex = activeIndex >= dynamicSlides.length ? 0 : activeIndex;
  const currentSlide = dynamicSlides[safeIndex]!;

  const handlePrev = () => {
    setActiveIndex((prev) =>
      prev === 0 ? dynamicSlides.length - 1 : prev - 1
    );
  };

  const handleNext = () => {
    setActiveIndex((prev) =>
      prev === dynamicSlides.length - 1 ? 0 : prev + 1
    );
  };

  return (
    <div>
      <GlassCard className="relative mt-20 grid grid-cols-1 items-center gap-10 rounded-[36px] p-8 md:grid-cols-12 md:p-12">
        <div className="flex justify-center md:col-span-5">
          <img
            src={currentSlide.coverAsset.thumbnail_url}
            alt={currentSlide.category.name}
            className="-mt-16 h-72 w-72 rounded-3xl object-cover drop-shadow-[0_25px_32px_rgba(0,0,0,0.85)] transition duration-300 md:-my-16 md:h-80 md:w-80"
          />
        </div>

        <div className="md:col-span-7">
          <span className="inline-block rounded-full border border-lime-400/30 bg-lime-400/10 px-3 py-1 text-xs font-medium text-lime-300">
            {currentSlide.count} Aset 3D Tersedia
          </span>

          <h3 className="mt-3 text-2xl font-bold leading-snug text-white sm:text-3xl">
            Koleksi {currentSlide.category.name}
          </h3>

          <p className="mt-4 text-sm leading-relaxed text-neutral-300">
            Jelajahi seluruh model tiga dimensi terkurasi pada kategori{' '}
            <strong className="text-white">{currentSlide.category.name}</strong>.
            Setiap aset dilengkapi informasi versi Blender, mesin render, dan lisensi penggunaan.
          </p>

          <p className="mt-3 text-sm leading-relaxed text-neutral-400">
            Unggulan terbaru: {currentSlide.coverAsset.title} (
            {currentSlide.coverAsset.blender_version}).
          </p>

          <div className="mt-7 flex items-center justify-between">
            <a
              href="#top-selling"
              onClick={() => onSelectCategory(currentSlide.category.id)}
              className="rounded-xl border border-white/35 px-8 py-2.5 text-sm font-medium text-white transition hover:border-lime-400 hover:bg-lime-400/15"
            >
              Filter Kategori
            </a>

            <div className="flex items-center gap-4 text-sm text-neutral-300">
              <button
                type="button"
                aria-label="Kategori sebelumnya"
                onClick={handlePrev}
                className="p-1 transition hover:text-white"
              >
                &lsaquo;
              </button>
              <span className="font-mono text-xs tracking-widest">
                {String(safeIndex + 1).padStart(2, '0')}/
                {String(dynamicSlides.length).padStart(2, '0')}
              </span>
              <button
                type="button"
                aria-label="Kategori berikutnya"
                onClick={handleNext}
                className="p-1 transition hover:text-white"
              >
                &rsaquo;
              </button>
            </div>
          </div>
        </div>
      </GlassCard>

      <div className="mt-6 flex items-center justify-center gap-2">
        {dynamicSlides.map((slide, idx) => (
          <button
            key={slide.category.id}
            type="button"
            aria-label={`Pilih kategori ${slide.category.name}`}
            onClick={() => setActiveIndex(idx)}
            className={`h-1.5 rounded-full transition-all ${
              idx === safeIndex ? 'w-6 bg-white' : 'w-1.5 bg-white/35'
            }`}
          />
        ))}
      </div>
    </div>
  );
}