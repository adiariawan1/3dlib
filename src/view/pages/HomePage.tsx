import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchApprovedAssets } from '../../lib/api/assets.api';
import { formatNumber } from '../../lib/format';
import { AssetCard } from '../component/AssetCard';
import { CollectionShowcaseCard } from '../component/CollectionShowcaseCard';
import { getActiveRoleKey } from '../component/constants';
import { GlassCard } from '../component/GlassCard';
import { useMarketplace } from '../component/marketplaceContext';
import { SectionHeading } from '../component/SectionHeading';
import { TrendyAssetCard } from '../component/TrendyAssetCard';

interface CategoryCountsState {
  loaded: boolean;
  total: number;
  counts: Record<number, number>;
}

export function HomePage() {
  const navigate = useNavigate();
  const {
    profile,
    categories,
    assets,
    loadingAssets,
    selectedCategoryId,
    setSelectedCategoryId,
    searchQuery,
    setSearchQuery,
    addToCart,
    isInCart,
    openAssetDetail,
    openAuthModal,
    lastRealtimeSyncAt,
  } = useMarketplace();

  const [heroSlideIndex, setHeroSlideIndex] = useState(0);
  const [categoryStats, setCategoryStats] = useState<CategoryCountsState>({
    loaded: false,
    total: 0,
    counts: {},
  });

  useEffect(() => {
    let cancelled = false;

    fetchApprovedAssets()
      .then((allPublished) => {
        if (cancelled) return;
        const nextCounts: Record<number, number> = {};
        for (const item of allPublished ?? []) {
          const catId = (item as { categories?: { id?: number } | null }).categories?.id;
          if (typeof catId === 'number') {
            nextCounts[catId] = (nextCounts[catId] ?? 0) + 1;
          }
        }
        setCategoryStats({
          loaded: true,
          total: (allPublished ?? []).length,
          counts: nextCounts,
        });
      })
      .catch(() => {
        // Fallback ke jumlah aset yang sudah dimuat
      });

    return () => {
      cancelled = true;
    };
  }, [lastRealtimeSyncAt, categories.length]);

  const activeRole = getActiveRoleKey(profile?.role);
  const hasActiveFilter = selectedCategoryId !== undefined || searchQuery.trim() !== '';

  const fallbackCounts = useMemo(() => {
    const map: Record<number, number> = {};
    for (const item of assets) {
      const catId = item.categories?.id;
      if (typeof catId === 'number') {
        map[catId] = (map[catId] ?? 0) + 1;
      }
    }
    return map;
  }, [assets]);

  const effectiveCategoryCounts = categoryStats.loaded ? categoryStats.counts : fallbackCounts;
  const totalPublishedCount = categoryStats.loaded ? categoryStats.total : assets.length;

  const heroItems = assets.slice(0, 3);
  const safeHeroIndex = heroSlideIndex >= heroItems.length ? 0 : heroSlideIndex;
  const activeHeroAsset = heroItems[safeHeroIndex];
  const trendyAssets = assets.slice(0, 2);
  const spotlightAssets = assets.slice(0, 3);

  const isOwnHeroAsset = Boolean(
    profile?.role === 'seller' &&
      activeHeroAsset &&
      (activeHeroAsset.seller_id === profile.id || activeHeroAsset.profiles?.id === profile.id)
  );

  const renderEmptyState = () => {
    if (hasActiveFilter) {
      return (
        <GlassCard className="mx-auto mt-14 max-w-md rounded-3xl p-8 text-center">
          <h3 className="text-base font-semibold text-white">Tidak ada aset ditemukan</h3>
          <p className="mt-2 text-xs leading-relaxed text-neutral-400">
            Belum ada model 3D yang cocok dengan filter aktif.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategoryId(undefined);
              setSearchQuery('');
            }}
            className="mt-5 rounded-xl bg-lime-400 px-5 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-lime-300"
          >
            Tampilkan Semua
          </button>
        </GlassCard>
      );
    }

    const emptyCopy =
      activeRole === 'buyer'
        ? {
            title: 'Katalog sedang diperbarui',
            desc: 'Model 3D terbaru akan tampil di sini setelah lolos kurasi.',
            cta: 'Pustaka Saya',
            onAction: () => navigate('/library'),
          }
        : activeRole === 'seller'
          ? {
              title: 'Belum ada aset dipublikasikan',
              desc: 'Unggah model Blender pertama Anda melalui Studio Kreator.',
              cta: 'Unggah Aset',
              onAction: () => navigate('/studio/upload'),
            }
          : activeRole === 'admin'
            ? {
                title: 'Belum ada aset dipublikasikan',
                desc: 'Tinjau antrean moderasi di Dasbor Admin untuk memublikasikan aset ke katalog.',
                cta: 'Dasbor Admin',
                onAction: () => navigate('/admin'),
              }
            : {
                title: 'Katalog sedang disiapkan',
                desc: 'Masuk untuk mengakses pustaka unduhan atau studio kreator.',
                cta: 'Masuk',
                onAction: openAuthModal,
              };

    return (
      <GlassCard className="mx-auto mt-14 max-w-md rounded-3xl p-8 text-center">
        <h3 className="text-base font-semibold text-white">{emptyCopy.title}</h3>
        <p className="mt-2 text-xs leading-relaxed text-neutral-400">{emptyCopy.desc}</p>
        <button
          type="button"
          onClick={emptyCopy.onAction}
          className="mt-5 rounded-xl bg-lime-400 px-6 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-lime-300"
        >
          {emptyCopy.cta}
        </button>
      </GlassCard>
    );
  };

  return (
    <>
      {/* 1. BAGIAN HERO DINAMIS */}
      <section id="home" className="relative overflow-hidden pb-16 pt-10 sm:pb-20 sm:pt-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <h1 className="text-4xl font-bold leading-tight tracking-tight text-neutral-100 sm:text-6xl lg:text-7xl">
                Sculpt Unreal
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-neutral-300 sm:text-base">
                Lokakarya aset model tiga dimensi Blender terkurasi. Dilengkapi spesifikasi mesin
                render, topologi bersih, dan unduhan berkas aman langsung dari studio kreator.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-4 sm:gap-5">
                <a
                  href="#top-selling"
                  className="rounded-xl border border-white/40 px-8 py-3 text-sm font-medium text-white transition hover:border-lime-400 hover:bg-lime-400/10"
                >
                  Explore
                </a>

                {activeHeroAsset && (
                  <button
                    type="button"
                    onClick={() => openAssetDetail(activeHeroAsset)}
                    className="flex items-center gap-3 text-sm font-medium text-neutral-200 transition hover:text-lime-300"
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/40 bg-white/5">
                      <svg viewBox="0 0 24 24" className="ml-0.5 h-4 w-4 fill-current">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    </span>
                    <span>Inspect 3D Spec...</span>
                  </button>
                )}
              </div>

              {activeHeroAsset && (
                <GlassCard className="mt-14 max-w-xs rounded-3xl p-5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-lime-400/20 text-sm font-bold text-lime-300 ring-2 ring-lime-400/40">
                      {(
                        activeHeroAsset.profiles?.store_name ||
                        activeHeroAsset.profiles?.username ||
                        '3D'
                      )
                        .slice(0, 2)
                        .toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {activeHeroAsset.profiles?.store_name ||
                          activeHeroAsset.profiles?.username ||
                          'Studio Kreator'}
                      </p>
                      <p className="text-xs text-lime-300">Verified Blender Creator</p>
                    </div>
                  </div>
                  <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-neutral-300">
                    Merilis {activeHeroAsset.title} untuk {activeHeroAsset.blender_version} (
                    {activeHeroAsset.render_engine}).
                  </p>
                </GlassCard>
              )}
            </div>

            {activeHeroAsset && (
              <div className="mt-10 lg:col-span-5 lg:mt-0 lg:pt-8">
                <GlassCard className="relative mx-auto max-w-sm rounded-[32px] p-6 pt-0">
                  <div className="-mt-12 flex justify-center">
                    <img
                      src={activeHeroAsset.thumbnail_url}
                      alt={activeHeroAsset.title}
                      onClick={() => openAssetDetail(activeHeroAsset)}
                      className="h-56 w-56 cursor-pointer rounded-2xl object-cover drop-shadow-[0_22px_28px_rgba(0,0,0,0.75)] transition duration-300 hover:scale-105"
                    />
                  </div>

                  <div className="mt-5">
                    <span className="text-xs font-medium text-neutral-400">
                      Featured Asset • {activeHeroAsset.blender_version}
                    </span>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <h2 className="truncate text-xl font-semibold text-white">
                        {activeHeroAsset.title}
                      </h2>
                      <button
                        type="button"
                        aria-label="Detail aset"
                        onClick={() => openAssetDetail(activeHeroAsset)}
                        className="shrink-0 text-lg text-neutral-300 transition hover:text-lime-400"
                      >
                        &rsaquo;
                      </button>
                    </div>

                    {isOwnHeroAsset ? (
                      <button
                        type="button"
                        onClick={() => navigate('/studio/assets')}
                        className="mt-5 rounded-xl border border-lime-400/40 bg-lime-400/15 px-6 py-2.5 text-sm font-semibold text-lime-200 transition hover:bg-lime-400/25"
                      >
                        Kelola di Studio
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addToCart(activeHeroAsset)}
                        className="mt-5 rounded-xl border border-white/35 px-7 py-2.5 text-sm font-medium text-white transition hover:border-lime-400 hover:bg-lime-400/15"
                      >
                        {isInCart(activeHeroAsset.id) ? 'In Cart' : 'Buy Now'}
                      </button>
                    )}

                    {heroItems.length > 1 && (
                      <div className="mt-5 flex items-center justify-center gap-2">
                        {heroItems.map((item, idx) => (
                          <button
                            key={item.id}
                            type="button"
                            aria-label={`Slide ${idx + 1}`}
                            onClick={() => setHeroSlideIndex(idx)}
                            className={`h-1.5 rounded-full transition-all ${
                              idx === safeHeroIndex ? 'w-5 bg-white' : 'w-1.5 bg-white/35'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </GlassCard>
              </div>
            )}
          </div>

          {trendyAssets.length > 0 && (
            <div className="mt-24">
              <SectionHeading title="Our Trendy 3D Assets" withBrackets={false} />

              <div className="mt-16 space-y-16">
                {trendyAssets.map((asset, index) => (
                  <TrendyAssetCard
                    key={asset.id}
                    asset={asset}
                    imagePosition={index % 2 === 0 ? 'left' : 'right'}
                    onExplore={openAssetDetail}
                    onAddToCart={addToCart}
                    inCart={isInCart(asset.id)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. BAGIAN KATALOG UTAMA DINAMIS */}
      <section id="top-selling" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
        <SectionHeading title="Our Top Selling" />

        {categories.length > 0 && (
          <div className="mt-7 flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategoryId(undefined)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                selectedCategoryId === undefined
                  ? 'border-lime-400 bg-lime-400 font-semibold text-neutral-950'
                  : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:border-white/25 hover:text-white'
              }`}
            >
              <span>Semua</span>
              <span
                className={`text-[10px] ${
                  selectedCategoryId === undefined ? 'text-neutral-900' : 'text-neutral-500'
                }`}
              >
                {formatNumber(totalPublishedCount)}
              </span>
            </button>

            {categories.map((cat) => {
              const isSelected = selectedCategoryId === cat.id;
              const count = effectiveCategoryCounts[cat.id] ?? 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    isSelected
                      ? 'border-lime-400/50 bg-lime-400/15 text-lime-200'
                      : 'border-white/10 bg-white/[0.03] text-neutral-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <span>{cat.name}</span>
                  <span
                    className={`text-[10px] ${
                      isSelected ? 'text-lime-300' : 'text-neutral-500'
                    }`}
                  >
                    {formatNumber(count)}
                  </span>
                </button>
              );
            })}

            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCategoryId(undefined);
                  setSearchQuery('');
                }}
                className="rounded-full px-3 py-1.5 text-xs font-medium text-lime-300 transition hover:bg-lime-400/10"
              >
                Reset
              </button>
            )}
          </div>
        )}

        {searchQuery.trim() !== '' && (
          <div className="mt-4 flex items-center justify-center gap-2 text-xs text-neutral-400">
            <span>
              Pencarian: <strong className="text-neutral-200">&ldquo;{searchQuery.trim()}&rdquo;</strong>
            </span>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-lime-300 hover:underline"
            >
              Hapus
            </button>
          </div>
        )}

        {loadingAssets ? (
          <div className="mt-20 grid grid-cols-1 gap-x-8 gap-y-20 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((skeleton) => (
              <GlassCard key={skeleton} className="h-80 animate-pulse rounded-[30px] p-6">
                <div className="h-full w-full" />
              </GlassCard>
            ))}
          </div>
        ) : assets.length === 0 ? (
          renderEmptyState()
        ) : (
          <div className="mt-20 grid grid-cols-1 gap-x-8 gap-y-20 sm:grid-cols-2 lg:grid-cols-3">
            {assets.map((asset) => (
              <AssetCard
                key={asset.id}
                asset={asset}
                onExplore={openAssetDetail}
                onAddToCart={addToCart}
                inCart={isInCart(asset.id)}
              />
            ))}
          </div>
        )}
      </section>

      {/* 3. BAGIAN SOROTAN KREATOR DINAMIS */}
      {spotlightAssets.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
          <SectionHeading title="Featured Creators" />
          <div className="mt-16 grid grid-cols-1 gap-8 md:grid-cols-3">
            {spotlightAssets.map((asset) => {
              const studioName =
                asset.profiles?.store_name || asset.profiles?.username || 'Studio Kreator';
              return (
                <GlassCard key={asset.id} className="rounded-[30px] p-8">
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-lime-400/20 text-sm font-bold text-lime-300 ring-2 ring-white/15">
                      {studioName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-semibold text-white">
                        {studioName}
                      </h3>
                      <p className="text-xs text-lime-300">
                        {asset.blender_version} • {asset.render_engine}
                      </p>
                    </div>
                  </div>
                  <p className="mt-5 line-clamp-3 text-sm leading-relaxed text-neutral-300">
                    {asset.description ||
                      `Menghadirkan model ${asset.title} dengan standar produksi Blender siap pakai.`}
                  </p>
                </GlassCard>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. BAGIAN ETALASE KATEGORI DINAMIS */}
      {categories.length > 0 && assets.length > 0 && (
        <section id="collections" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
          <SectionHeading title="Our Best 3D Pack" />
          <CollectionShowcaseCard
            categories={categories}
            assets={assets}
            onSelectCategory={setSelectedCategoryId}
          />
        </section>
      )}
    </>
  );
}
