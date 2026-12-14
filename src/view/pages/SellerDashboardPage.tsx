import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { activateSellerStudio, formatAuthError } from '../../lib/auth/auth.service';
import { isStudioSection, STUDIO_SECTIONS } from '../component/constants';
import { EmptyState } from '../component/EmptyState';
import { GlassCard } from '../component/GlassCard';
import { useMarketplace } from '../component/marketplaceContext';
import { SectionHeading } from '../component/SectionHeading';
import type { SellerStudioSection } from '../component/types';
import { LedgerSection } from '../component/seller/LedgerSection';
import { ManageAssetsSection } from '../component/seller/ManageAssetsSection';
import { OverviewSection } from '../component/seller/OverviewSection';
import { PayoutSection } from '../component/seller/PayoutSection';
import { StudioSidebar } from '../component/seller/StudioSidebar';
import { UploadAssetSection } from '../component/seller/UploadAssetSection';
import { useSellerStudio } from '../component/seller/useSellerStudio';

export function SellerDashboardPage() {
  const { section: sectionParam } = useParams<{ section?: string }>();
  const {
    profile,
    sessionReady,
    refreshProfile,
    categories,
    refreshCatalog,
    openAuthModal,
  } = useMarketplace();

  const [studioNameInput, setStudioNameInput] = useState('');
  const [activatingStudio, setActivatingStudio] = useState(false);
  const [activationError, setActivationError] = useState<string | null>(null);

  const activeSection: SellerStudioSection = isStudioSection(sectionParam)
    ? sectionParam
    : 'overview';

  const canAccessStudio = profile?.role === 'seller' || profile?.role === 'admin';
  const studio = useSellerStudio(canAccessStudio && profile ? profile.id : null);

  const handleActivateStudio = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = studioNameInput.trim();
    if (trimmed.length < 2 || trimmed.length > 60) {
      setActivationError('Nama Studio harus 2–60 karakter.');
      return;
    }

    setActivatingStudio(true);
    setActivationError(null);
    try {
      await activateSellerStudio(trimmed);
      await refreshProfile();
      setStudioNameInput('');
    } catch (err) {
      setActivationError(formatAuthError(err).message);
    } finally {
      setActivatingStudio(false);
    }
  };

  if (!sessionReady) {
    return (
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
        <GlassCard className="h-64 animate-pulse rounded-[32px] p-8">
          <div className="h-full w-full" />
        </GlassCard>
      </section>
    );
  }

  if (!profile) {
    return (
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
        <EmptyState
          title="Masuk ke Studio Kreator"
          description="Unggah model Blender, pantau penjualan, dan ajukan pencairan saldo."
          action={
            <>
              <button
                type="button"
                onClick={openAuthModal}
                className="rounded-xl bg-lime-400 px-6 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-lime-300"
              >
                Masuk
              </button>
              <Link
                to="/"
                className="rounded-xl border border-white/20 px-5 py-2.5 text-xs text-neutral-300 transition hover:bg-white/10"
              >
                Katalog
              </Link>
            </>
          }
        />
      </section>
    );
  }

  if (!canAccessStudio) {
    return (
      <section className="mx-auto max-w-md px-4 py-16 sm:px-6 sm:py-20">
        <GlassCard className="rounded-3xl p-7">
          <h2 className="text-lg font-semibold text-white">Studio Kreator</h2>
          <p className="mt-2 text-xs leading-relaxed text-neutral-400">
            Akun @{profile.username} saat ini berperan sebagai Pembeli. Aktifkan Studio Kreator
            untuk mulai mengunggah dan menjual aset .blend.
          </p>

          {activationError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
            >
              {activationError}
            </div>
          )}

          <form onSubmit={handleActivateStudio} className="mt-5 space-y-3">
            <input
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={studioNameInput}
              onChange={(e) => setStudioNameInput(e.target.value)}
              placeholder="Nama Studio (mis. Bali 3D Forge)"
              className="w-full rounded-xl border border-white/12 bg-[#131a15] px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-lime-400"
            />
            <button
              type="submit"
              disabled={activatingStudio}
              className="w-full rounded-xl bg-lime-400 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-lime-300 disabled:opacity-55"
            >
              {activatingStudio ? 'Mengaktifkan...' : 'Aktifkan Studio'}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-xs">
            <Link to="/library" className="font-medium text-sky-300 hover:underline">
              Pustaka Saya
            </Link>
            <Link to="/" className="text-neutral-400 transition hover:text-white">
              Kembali ke Katalog
            </Link>
          </div>
        </GlassCard>
      </section>
    );
  }

  const isAdmin = profile.role === 'admin';
  const assets = studio.data?.assets ?? [];
  const ledgers = studio.data?.ledgers ?? [];
  const payouts = studio.data?.payouts ?? [];
  const pendingReviewCount = assets.filter((asset) => asset.status === 'pending_review').length;
  const activeMeta = STUDIO_SECTIONS.find((item) => item.id === activeSection);

  const handleDataChanged = () => {
    studio.refresh();
    refreshCatalog();
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <SectionHeading title="Studio Kreator" className="justify-start" />
          <p className="mt-2 text-xs text-neutral-400">
            {activeMeta?.label} — {activeMeta?.description}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Link
              to="/admin"
              className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-neutral-950 transition hover:bg-amber-300"
            >
              Moderasi Admin
            </Link>
          )}
          <button
            type="button"
            onClick={studio.refresh}
            className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs text-neutral-200 transition hover:border-lime-400/50 hover:text-lime-300"
          >
            Segarkan
          </button>
        </div>
      </div>

      {studio.error && (
        <div className="mb-6 rounded-2xl border border-red-400/35 bg-red-500/10 p-4 text-xs text-red-200">
          {studio.error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <StudioSidebar
            profile={profile}
            activeSection={activeSection}
            balance={studio.balance}
            pendingReviewCount={pendingReviewCount}
          />
        </div>

        <div className="min-w-0 lg:col-span-9">
          {activeSection === 'overview' && (
            <OverviewSection
              data={studio.data}
              balance={studio.balance}
              loading={studio.loading}
            />
          )}

          {activeSection === 'upload' && (
            <UploadAssetSection
              sellerId={profile.id}
              categories={categories}
              onUploaded={handleDataChanged}
            />
          )}

          {activeSection === 'assets' && (
            <ManageAssetsSection
              sellerId={profile.id}
              assets={assets}
              categories={categories}
              loading={studio.loading}
              onChanged={handleDataChanged}
            />
          )}

          {activeSection === 'ledger' && (
            <LedgerSection ledgers={ledgers} assets={assets} loading={studio.loading} />
          )}

          {activeSection === 'payout' && (
            <PayoutSection
              sellerId={profile.id}
              balance={studio.balance}
              payouts={payouts}
              loading={studio.loading}
              onRequested={studio.refresh}
            />
          )}
        </div>
      </div>
    </section>
  );
}
