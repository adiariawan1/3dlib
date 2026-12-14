import { NavLink } from 'react-router-dom';
import type { SellerBalanceSummary } from '../../../lib/api/orders.api';
import { formatRupiah } from '../../../lib/format';
import type { ProfileRow } from '../../../types/database.types';
import { STUDIO_SECTIONS } from '../constants';
import type { SellerStudioSection } from '../types';
import { GlassCard } from '../GlassCard';

interface StudioSidebarProps {
  profile: ProfileRow;
  activeSection: SellerStudioSection;
  balance: SellerBalanceSummary | null;
  pendingReviewCount: number;
}

const SECTION_ICONS: Record<SellerStudioSection, string> = {
  overview: 'M4 13h6V4H4v9zm0 7h6v-5H4v5zm10 0h6v-9h-6v9zm0-16v5h6V4h-6z',
  upload: 'M12 16V4m0 0l-4 4m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3',
  assets: 'M12 2L3 7v10l9 5 9-5V7l-9-5zM12 22V12M21 7l-9 5-9-5',
  ledger: 'M5 4h14v16H5zM9 8h6M9 12h6M9 16h4',
  payout: 'M3 7h18v10H3zM3 11h18M7 15h3',
};

function sectionPath(section: SellerStudioSection): string {
  return section === 'overview' ? '/studio' : `/studio/${section}`;
}

export function StudioSidebar({
  profile,
  activeSection,
  balance,
  pendingReviewCount,
}: StudioSidebarProps) {
  const studioName = profile.store_name || profile.username;

  return (
    <aside className="lg:sticky lg:top-24 lg:self-start">
      <GlassCard className="rounded-[28px] p-5">
        <div className="flex items-center gap-3 border-b border-white/10 pb-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-lime-400/20 text-sm font-bold text-lime-300 ring-2 ring-lime-400/40">
            {studioName.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{studioName}</p>
            <p className="text-[11px] text-lime-300">Studio Kreator • {profile.role}</p>
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-lime-400/25 bg-lime-400/[0.07] p-3">
          <p className="text-[11px] text-lime-200">Saldo Tersedia</p>
          <p className="mt-0.5 text-lg font-bold text-white">
            {balance ? formatRupiah(balance.availableBalance) : '—'}
          </p>
        </div>

        <nav className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:flex lg:flex-col lg:gap-1">
          {STUDIO_SECTIONS.map((section) => {
            const active = section.id === activeSection;
            return (
              <NavLink
                key={section.id}
                to={sectionPath(section.id)}
                end
                className={`flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-xs transition ${
                  section.id === 'overview' ? 'col-span-2 sm:col-span-1' : ''
                } ${
                  active
                    ? 'bg-lime-400 text-neutral-950'
                    : 'bg-white/[0.03] text-neutral-300 hover:bg-white/[0.08] hover:text-white lg:bg-transparent'
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d={SECTION_ICONS[section.id]} />
                </svg>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{section.label}</span>
                  <span
                    className={`hidden text-[10px] lg:block ${
                      active ? 'text-neutral-800' : 'text-neutral-500'
                    }`}
                  >
                    {section.description}
                  </span>
                </span>
                {section.id === 'assets' && pendingReviewCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? 'bg-neutral-950/20 text-neutral-950' : 'bg-amber-400/20 text-amber-300'
                    }`}
                  >
                    {pendingReviewCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>
      </GlassCard>
    </aside>
  );
}
