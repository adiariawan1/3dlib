import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import type { CategoryRow, ProfileRow } from '../../types/database.types';
import { getActiveRoleKey, ROLE_UI_META } from './constants';
import type { WorkspaceTab } from './types';

interface NavbarProps {
  categories: CategoryRow[];
  selectedCategoryId: number | undefined;
  onSelectCategory: (categoryId: number | undefined) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  cartCount: number;
  profile: ProfileRow | null;
  onOpenAuth: () => void;
  onOpenWorkspace: (tab: WorkspaceTab) => void;
  onLogout: () => Promise<void>;
}

const menuItemClass =
  'flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-medium text-neutral-200 transition hover:bg-white/[0.07] hover:text-white';

export function Navbar({
  categories,
  selectedCategoryId,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  cartCount,
  profile,
  onOpenAuth,
  onOpenWorkspace,
  onLogout,
}: NavbarProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileCatsOpen, setMobileCatsOpen] = useState(false);

  const activeRole = getActiveRoleKey(profile?.role);
  const roleMeta = ROLE_UI_META[activeRole];
  const isAdmin = profile?.role === 'admin';
  const isSeller = profile?.role === 'seller';
  const activeCategoryName = categories.find((c) => c.id === selectedCategoryId)?.name;

  const closeAllMenus = () => {
    setDropdownOpen(false);
    setUserMenuOpen(false);
    setMobileNavOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-white/[0.08] bg-[#0b0f0c]/92 backdrop-blur-2xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3.5 sm:gap-3 sm:px-6 sm:py-4">
        {/* KIRI: HAMBURGER MOBILE + LOGO */}
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            aria-label={mobileNavOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            aria-expanded={mobileNavOpen}
            onClick={() => {
              setMobileNavOpen((prev) => !prev);
              setUserMenuOpen(false);
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-neutral-200 transition hover:border-lime-400/40 hover:text-white md:hidden"
          >
            {mobileNavOpen ? (
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 7h16M4 12h16M4 17h12" strokeLinecap="round" />
              </svg>
            )}
          </button>

          <Link
            to="/#home"
            onClick={() => {
              onSelectCategory(undefined);
              closeAllMenus();
            }}
            className="flex shrink-0 items-center gap-2.5 text-white transition hover:opacity-90"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-lime-400/35 bg-lime-400/12 text-lime-300">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
                <path d="M12 22V12" />
                <path d="M21 7l-9 5-9-5" />
              </svg>
            </span>
            <span className="text-lg font-bold tracking-tight sm:text-xl">3DLib.</span>
          </Link>
        </div>

        {/* TENGAH: NAVIGASI DESKTOP */}
        <nav className="hidden items-center gap-7 text-sm font-medium text-neutral-300 md:flex lg:gap-8">
          <Link
            to="/#home"
            onClick={() => {
              onSelectCategory(undefined);
              setDropdownOpen(false);
            }}
            className="transition hover:text-white"
          >
            Home
          </Link>

          {/* MEGA-DROPDOWN ASSET TYPES (SOLID DARK, 2 KOLOM) */}
          <div
            className="relative"
            onMouseEnter={() => setDropdownOpen(true)}
            onMouseLeave={() => setDropdownOpen(false)}
          >
            <button
              type="button"
              aria-expanded={dropdownOpen}
              onClick={() => setDropdownOpen((prev) => !prev)}
              className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 transition ${
                dropdownOpen || selectedCategoryId !== undefined
                  ? 'bg-white/[0.06] text-white'
                  : 'hover:text-white'
              }`}
            >
              <span>{activeCategoryName ?? 'Asset Types'}</span>
              <svg
                viewBox="0 0 20 20"
                className={`h-3.5 w-3.5 text-lime-400 transition-transform duration-200 ${
                  dropdownOpen ? 'rotate-180' : ''
                }`}
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                  clipRule="evenodd"
                />
              </svg>
            </button>

            {dropdownOpen && (
              <div className="absolute left-1/2 top-full z-50 -translate-x-1/2 pt-3">
                <div className="w-[460px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/12 bg-[#101612] shadow-[0_28px_64px_-12px_rgba(0,0,0,0.92)] ring-1 ring-inset ring-white/[0.05]">
                  <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#141c17] px-4 py-3">
                    <p className="text-xs font-semibold text-white">Kategori Aset</p>
                    <Link
                      to="/#top-selling"
                      onClick={() => {
                        onSelectCategory(undefined);
                        setDropdownOpen(false);
                      }}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        selectedCategoryId === undefined
                          ? 'bg-lime-400 text-neutral-950'
                          : 'border border-white/15 bg-white/[0.04] text-neutral-200 hover:border-lime-400/40 hover:text-lime-300'
                      }`}
                    >
                      Semua
                    </Link>
                  </div>

                  {categories.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-neutral-400">
                      Belum ada kategori tersedia.
                    </div>
                  ) : (
                    <div className="grid max-h-[60vh] grid-cols-2 gap-1.5 overflow-y-auto p-3">
                      {categories.map((cat) => {
                        const isSelected = selectedCategoryId === cat.id;
                        return (
                          <Link
                            key={cat.id}
                            to="/#top-selling"
                            onClick={() => {
                              onSelectCategory(cat.id);
                              setDropdownOpen(false);
                            }}
                            className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs font-medium transition ${
                              isSelected
                                ? 'border border-lime-400/35 bg-lime-400/15 text-lime-200'
                                : 'border border-transparent text-neutral-300 hover:border-white/10 hover:bg-white/[0.06] hover:text-white'
                            }`}
                          >
                            <span className="truncate">{cat.name}</span>
                            {isSelected && (
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-lime-400" />
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <Link
            to="/#collections"
            onClick={() => setDropdownOpen(false)}
            className="transition hover:text-white"
          >
            Collections
          </Link>

          <Link
            to="/#contact"
            onClick={() => setDropdownOpen(false)}
            className="transition hover:text-white"
          >
            Contact
          </Link>
        </nav>

        {/* KANAN: SEARCH, KERANJANG, AKUN */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          {searchOpen && (
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari model .blend..."
              className="hidden w-44 rounded-full border border-white/15 bg-[#131a15] px-3.5 py-1.5 text-xs text-white placeholder-neutral-400 outline-none focus:border-lime-400 sm:block lg:w-52"
            />
          )}

          <button
            type="button"
            aria-label="Cari aset"
            aria-expanded={searchOpen}
            onClick={() => setSearchOpen((prev) => !prev)}
            className={`rounded-full p-2 transition ${
              searchOpen || searchQuery.trim() !== ''
                ? 'bg-lime-400/15 text-lime-300'
                : 'text-neutral-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
          </button>

          <button
            type="button"
            aria-label="Keranjang belanja"
            onClick={() => {
              closeAllMenus();
              onOpenWorkspace('cart');
            }}
            className="relative rounded-full p-2 text-neutral-300 transition hover:bg-white/10 hover:text-white"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M6 7h12l-1 13H7L6 7z" />
              <path d="M9 7V5a3 3 0 016 0v2" />
            </svg>
            {cartCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-lime-400 px-1 text-[10px] font-bold text-neutral-950">
                {cartCount}
              </span>
            )}
          </button>

          <div className="relative">
            <button
              type="button"
              aria-label="Menu pengguna"
              aria-expanded={userMenuOpen}
              onClick={() => {
                if (!profile) {
                  closeAllMenus();
                  onOpenAuth();
                } else {
                  setMobileNavOpen(false);
                  setUserMenuOpen((prev) => !prev);
                }
              }}
              className="flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-neutral-200 transition hover:border-white/25 hover:text-white"
            >
              {profile ? (
                <>
                  <span className={`h-2 w-2 shrink-0 rounded-full ${roleMeta.dotClass}`} />
                  <span className="max-w-20 truncate text-neutral-100 sm:max-w-28">
                    @{profile.username}
                  </span>
                </>
              ) : (
                <span className="font-semibold text-white">Masuk</span>
              )}
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-neutral-400" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 8h16" />
                <path d="M8 16h12" />
              </svg>
            </button>

            {profile && userMenuOpen && (
              <>
                <button
                  type="button"
                  aria-label="Tutup menu"
                  onClick={() => setUserMenuOpen(false)}
                  className="fixed inset-0 z-40 cursor-default"
                />
                <div className="absolute right-0 top-full z-50 mt-2.5 w-60 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/12 bg-[#101612] p-2 shadow-[0_24px_56px_-12px_rgba(0,0,0,0.92)] ring-1 ring-inset ring-white/[0.05]">
                  <div className="rounded-xl bg-[#141c17] px-3.5 py-2.5">
                    <p className="truncate text-sm font-semibold text-white">
                      {profile.store_name || profile.full_name || profile.username}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-neutral-400">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${roleMeta.dotClass}`} />
                      <span className={roleMeta.accentTextClass}>{roleMeta.shortLabel}</span>
                      <span>· @{profile.username}</span>
                    </p>
                  </div>

                  <div className="mt-1.5 space-y-0.5">
                    {isAdmin ? (
                      <NavLink
                        to="/admin"
                        onClick={() => setUserMenuOpen(false)}
                        className={menuItemClass}
                      >
                        <span className="text-amber-300">Dasbor Admin</span>
                        <span className="text-neutral-500">&rsaquo;</span>
                      </NavLink>
                    ) : (
                      <>
                        {isSeller && (
                          <>
                            <NavLink
                              to="/studio"
                              onClick={() => setUserMenuOpen(false)}
                              className={menuItemClass}
                            >
                              <span className="text-lime-300">Studio Kreator</span>
                              <span className="text-neutral-500">&rsaquo;</span>
                            </NavLink>
                            <NavLink
                              to="/studio/upload"
                              onClick={() => setUserMenuOpen(false)}
                              className={menuItemClass}
                            >
                              <span>Unggah Aset</span>
                              <span className="text-neutral-500">&rsaquo;</span>
                            </NavLink>
                          </>
                        )}

                        <NavLink
                          to="/library"
                          onClick={() => setUserMenuOpen(false)}
                          className={menuItemClass}
                        >
                          <span className={profile.role === 'buyer' ? 'text-sky-300' : ''}>
                            Pustaka Saya
                          </span>
                          <span className="text-neutral-500">&rsaquo;</span>
                        </NavLink>

                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            onOpenWorkspace('cart');
                          }}
                          className={menuItemClass}
                        >
                          <span>Keranjang</span>
                          <span className="text-[11px] text-neutral-400">{cartCount}</span>
                        </button>
                      </>
                    )}

                    <div className="my-1 border-t border-white/[0.08]" />

                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        void onLogout();
                      }}
                      className="block w-full rounded-xl px-3.5 py-2.5 text-left text-xs font-medium text-red-300 transition hover:bg-red-500/15"
                    >
                      Keluar
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* BAR PENCARIAN MOBILE (< sm) */}
      {searchOpen && (
        <div className="border-t border-white/[0.08] bg-[#0e1410] px-4 py-2.5 sm:hidden">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari model .blend..."
              className="w-full rounded-xl border border-white/15 bg-[#131a15] px-3.5 py-2 text-xs text-white placeholder-neutral-400 outline-none focus:border-lime-400"
            />
            {searchQuery.trim() !== '' && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="shrink-0 rounded-xl border border-white/15 px-3 py-2 text-xs text-neutral-300"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}

      {/* PANEL NAVIGASI MOBILE (< md) */}
      {mobileNavOpen && (
        <div className="border-t border-white/10 bg-[#0e1410] md:hidden">
          <div className="max-h-[calc(100dvh-4rem)] space-y-2 overflow-y-auto px-4 py-4">
            <Link
              to="/#home"
              onClick={() => {
                onSelectCategory(undefined);
                setMobileNavOpen(false);
              }}
              className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-neutral-200 transition hover:bg-white/[0.06] hover:text-white"
            >
              Home
            </Link>

            <div className="rounded-2xl border border-white/[0.08] bg-[#131a15]">
              <button
                type="button"
                aria-expanded={mobileCatsOpen}
                onClick={() => setMobileCatsOpen((prev) => !prev)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-sm font-medium text-white"
              >
                <span>
                  Asset Types{' '}
                  {activeCategoryName && (
                    <span className="ml-1 text-xs text-lime-300">• {activeCategoryName}</span>
                  )}
                </span>
                <span className="text-xs text-lime-400">{mobileCatsOpen ? '▴' : '▾'}</span>
              </button>

              {mobileCatsOpen && (
                <div className="border-t border-white/[0.08] p-2.5">
                  <Link
                    to="/#top-selling"
                    onClick={() => {
                      onSelectCategory(undefined);
                      setMobileNavOpen(false);
                    }}
                    className={`mb-2 block rounded-xl px-3 py-2 text-xs font-semibold ${
                      selectedCategoryId === undefined
                        ? 'bg-lime-400 text-neutral-950'
                        : 'bg-white/[0.05] text-neutral-200'
                    }`}
                  >
                    Semua Kategori ({categories.length})
                  </Link>
                  <div className="grid grid-cols-2 gap-1.5">
                    {categories.map((cat) => {
                      const active = selectedCategoryId === cat.id;
                      return (
                        <Link
                          key={cat.id}
                          to="/#top-selling"
                          onClick={() => {
                            onSelectCategory(cat.id);
                            setMobileNavOpen(false);
                          }}
                          className={`truncate rounded-xl px-2.5 py-2 text-xs transition ${
                            active
                              ? 'border border-lime-400/40 bg-lime-400/15 font-semibold text-lime-200'
                              : 'bg-white/[0.03] text-neutral-300 hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          {cat.name}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <Link
              to="/#collections"
              onClick={() => setMobileNavOpen(false)}
              className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-neutral-200 transition hover:bg-white/[0.06] hover:text-white"
            >
              Collections
            </Link>

            <Link
              to="/#contact"
              onClick={() => setMobileNavOpen(false)}
              className="block rounded-xl px-3.5 py-2.5 text-sm font-medium text-neutral-200 transition hover:bg-white/[0.06] hover:text-white"
            >
              Contact
            </Link>

            {profile && (
              <div className="space-y-2 border-t border-white/[0.08] pt-3">
                <div className="flex items-center gap-2 px-1 text-xs text-neutral-400">
                  <span className={`h-2 w-2 rounded-full ${roleMeta.dotClass}`} />
                  <span className="truncate font-medium text-white">@{profile.username}</span>
                  <span className={roleMeta.accentTextClass}>· {roleMeta.shortLabel}</span>
                </div>

                {isAdmin ? (
                  <NavLink
                    to="/admin"
                    onClick={() => setMobileNavOpen(false)}
                    className="block rounded-xl bg-amber-400 px-3 py-2.5 text-center text-xs font-bold text-neutral-950"
                  >
                    Dasbor Admin
                  </NavLink>
                ) : (
                  <div className={`grid gap-2 ${isSeller ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    {isSeller && (
                      <NavLink
                        to="/studio"
                        onClick={() => setMobileNavOpen(false)}
                        className="rounded-xl bg-lime-400 px-3 py-2.5 text-center text-xs font-bold text-neutral-950"
                      >
                        Studio Kreator
                      </NavLink>
                    )}
                    <NavLink
                      to="/library"
                      onClick={() => setMobileNavOpen(false)}
                      className={`rounded-xl px-3 py-2.5 text-center text-xs font-semibold ${
                        profile.role === 'buyer'
                          ? 'bg-sky-400 font-bold text-neutral-950'
                          : 'border border-white/12 bg-white/[0.04] text-white'
                      }`}
                    >
                      Pustaka Saya
                    </NavLink>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
