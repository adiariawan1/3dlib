import { useState } from 'react';
import type { CategoryRow, ProfileRow } from '../../types/database.types';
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
}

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
}: NavbarProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-white/10 bg-[#161b14]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
        <a
          href="#home"
          onClick={() => onSelectCategory(undefined)}
          className="flex items-center gap-2.5 text-white transition hover:opacity-90"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-lime-400/40 bg-lime-400/15 text-lime-300">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
              <path d="M12 22V12" />
              <path d="M21 7l-9 5-9-5" />
            </svg>
          </span>
          <span className="text-xl font-bold tracking-tight">3DLib.</span>
        </a>

        <nav className="hidden items-center gap-8 text-sm font-medium text-neutral-300 md:flex">
          <a
            href="#home"
            onClick={() => onSelectCategory(undefined)}
            className="transition hover:text-white"
          >
            Home
          </a>

          <div
            className="relative"
            onMouseEnter={() => setDropdownOpen(true)}
            onMouseLeave={() => setDropdownOpen(false)}
          >
            <button
              type="button"
              onClick={() => setDropdownOpen((prev) => !prev)}
              className="flex items-center gap-1 transition hover:text-white"
            >
              <span>Asset Types</span>
              <span className="text-xs text-lime-400">▾</span>
            </button>

            {dropdownOpen && (
              <div className="glass-panel absolute left-0 top-full mt-2 w-56 rounded-2xl p-2">
                <button
                  type="button"
                  onClick={() => {
                    onSelectCategory(undefined);
                    setDropdownOpen(false);
                  }}
                  className={`block w-full rounded-xl px-3 py-2 text-left text-xs transition ${
                    selectedCategoryId === undefined
                      ? 'bg-lime-400/20 text-lime-300'
                      : 'text-neutral-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  Semua Kategori 3D
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      onSelectCategory(cat.id);
                      setDropdownOpen(false);
                    }}
                    className={`mt-1 block w-full rounded-xl px-3 py-2 text-left text-xs transition ${
                      selectedCategoryId === cat.id
                        ? 'bg-lime-400/20 text-lime-300'
                        : 'text-neutral-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <a href="#collections" className="transition hover:text-white">
            Collections
          </a>

          <a href="#contact" className="transition hover:text-white">
            Contact
          </a>
        </nav>

        <div className="flex items-center gap-4">
          {searchOpen && (
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari model .blend..."
              className="w-40 rounded-full border border-white/20 bg-white/5 px-3.5 py-1.5 text-xs text-white placeholder-neutral-400 outline-none focus:border-lime-400 sm:w-52"
            />
          )}

          <button
            type="button"
            aria-label="Cari aset"
            onClick={() => setSearchOpen((prev) => !prev)}
            className="rounded-full p-2 text-neutral-300 transition hover:bg-white/10 hover:text-white"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
          </button>

          <button
            type="button"
            aria-label="Keranjang belanja"
            onClick={() => onOpenWorkspace('cart')}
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

          <button
            type="button"
            aria-label="Menu pengguna"
            onClick={() => {
              if (!profile) {
                onOpenAuth();
              } else if (profile.role === 'admin') {
                onOpenWorkspace('admin');
              } else if (profile.role === 'seller') {
                onOpenWorkspace('seller');
              } else {
                onOpenWorkspace('downloads');
              }
            }}
            className="flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-neutral-200 transition hover:border-lime-400/50 hover:text-white"
          >
            {profile ? (
              <span className="max-w-24 truncate text-lime-300">@{profile.username}</span>
            ) : (
              <span className="hidden sm:inline">Masuk</span>
            )}
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 8h16" />
              <path d="M8 16h12" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}