import { useEffect, useState, type FormEvent } from 'react';
import {
  fetchEnabledOAuthProviders,
  formatAuthError,
  loginUser,
  loginWithOAuth,
  registerUser,
  type FormattedAuthError,
  type OAuthProvider,
} from '../../lib/auth/auth.service';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

const RATE_LIMIT_COOLDOWN_SECONDS = 30;

export function AuthModal({ isOpen, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<'buyer' | 'seller'>('buyer');
  const [storeName, setStoreName] = useState('');
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<OAuthProvider | null>(null);
  const [enabledProviders, setEnabledProviders] = useState<OAuthProvider[]>([]);
  const [authError, setAuthError] = useState<FormattedAuthError | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const isCoolingDown = cooldownSeconds > 0;

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    fetchEnabledOAuthProviders()
      .then((providers) => {
        if (!cancelled) {
          setEnabledProviders(providers);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEnabledProviders([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isCoolingDown) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isCoolingDown]);

  if (!isOpen) return null;

  const isBusy = loading || oauthLoading !== null;
  const hasGoogle = enabledProviders.includes('google');
  const hasGithub = enabledProviders.includes('github');
  const hasOAuth = hasGoogle || hasGithub;

  const handleOAuthLogin = async (provider: OAuthProvider) => {
    setOauthLoading(provider);
    setAuthError(null);

    try {
      const intent =
        mode === 'register'
          ? {
              role,
              storeName: role === 'seller' ? storeName.trim() || undefined : undefined,
            }
          : undefined;
      await loginWithOAuth(provider, intent);
    } catch (err) {
      setAuthError(formatAuthError(err));
      setOauthLoading(null);
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isCoolingDown || isBusy) return;

    if (mode === 'register' && role === 'seller' && storeName.trim().length < 2) {
      setAuthError({
        message: 'Nama Studio minimal 2 karakter.',
        isRateLimited: false,
        providerDisabled: false,
      });
      return;
    }

    setLoading(true);
    setAuthError(null);

    try {
      if (mode === 'login') {
        await loginUser(email, password);
      } else {
        await registerUser({
          email,
          password,
          username,
          role,
          storeName: role === 'seller' ? storeName.trim() : undefined,
        });
      }
      await onSuccess();
      onClose();
    } catch (err) {
      const formatted = formatAuthError(err);
      setAuthError(formatted);
      if (formatted.isRateLimited) {
        setCooldownSeconds(RATE_LIMIT_COOLDOWN_SECONDS);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative max-h-[90dvh] w-full max-w-[400px] overflow-y-auto rounded-3xl border border-white/12 bg-[#101612] p-6 shadow-[0_32px_72px_-16px_rgba(0,0,0,0.92)] ring-1 ring-inset ring-white/[0.06]">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-xl font-semibold tracking-tight text-white">
            {mode === 'login' ? 'Masuk' : 'Buat Akun'}
          </h3>
          <button
            type="button"
            aria-label="Tutup"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 transition hover:bg-white/10 hover:text-white"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {authError && (
          <div
            role="alert"
            className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
              authError.isRateLimited || authError.providerDisabled
                ? 'border-amber-400/40 bg-amber-400/10 text-amber-100'
                : 'border-red-500/35 bg-red-500/10 text-red-200'
            }`}
          >
            <p>{authError.message}</p>
            {authError.isRateLimited && isCoolingDown && (
              <p className="mt-1 font-mono text-[11px] text-amber-300">
                Coba lagi dalam {cooldownSeconds} dtk.
              </p>
            )}
          </div>
        )}

        {mode === 'register' && (
          <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-[#131a15] p-1">
            <button
              type="button"
              onClick={() => setRole('buyer')}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                role === 'buyer'
                  ? 'bg-sky-400/15 text-sky-300 ring-1 ring-inset ring-sky-400/35'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              Pembeli
            </button>
            <button
              type="button"
              onClick={() => setRole('seller')}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                role === 'seller'
                  ? 'bg-lime-400/15 text-lime-300 ring-1 ring-inset ring-lime-400/35'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              Kreator
            </button>
          </div>
        )}

        {hasOAuth && (
          <>
            <div
              className={`${mode === 'register' ? 'mt-3.5' : 'mt-5'} grid gap-2.5 ${
                hasGoogle && hasGithub ? 'grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {hasGoogle && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleOAuthLogin('google')}
                  className="flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-[#161e19] px-3.5 text-xs font-semibold text-white transition hover:border-white/30 hover:bg-[#1c2620] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.51 5.51 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.57-5.15 3.57-8.65Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.29v3.1A12 12 0 0 0 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.57.38-2.29V6.61H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l3.99-3.1Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l3.99 3.1c.95-2.84 3.6-4.95 6.72-4.95Z"
                    />
                  </svg>
                  <span>{oauthLoading === 'google' ? 'Memuat...' : 'Google'}</span>
                </button>
              )}

              {hasGithub && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleOAuthLogin('github')}
                  className="flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-[#161e19] px-3.5 text-xs font-semibold text-white transition hover:border-white/30 hover:bg-[#1c2620] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4 shrink-0 fill-current text-white"
                    aria-hidden="true"
                  >
                    <path
                      fillRule="evenodd"
                      clipRule="evenodd"
                      d="M12 1.5C6.2 1.5 1.5 6.2 1.5 12c0 4.64 3.01 8.58 7.18 9.97.53.1.72-.23.72-.51 0-.25-.01-.92-.01-1.8-2.92.63-3.54-1.41-3.54-1.41-.48-1.21-1.17-1.54-1.17-1.54-.95-.65.07-.64.07-.64 1.06.07 1.61 1.09 1.61 1.09.94 1.61 2.46 1.14 3.06.87.1-.68.37-1.14.67-1.4-2.33-.27-4.78-1.17-4.78-5.19 0-1.15.41-2.08 1.08-2.82-.11-.26-.47-1.33.1-2.78 0 0 .88-.28 2.89 1.08a10.02 10.02 0 0 1 5.26 0c2-1.36 2.88-1.08 2.88-1.08.58 1.45.22 2.52.11 2.78.67.74 1.08 1.67 1.08 2.82 0 4.03-2.46 4.92-4.8 5.18.38.33.72.97.72 1.96 0 1.42-.01 2.56-.01 2.91 0 .28.19.61.73.51A10.5 10.5 0 0 0 22.5 12c0-5.8-4.7-10.5-10.5-10.5Z"
                    />
                  </svg>
                  <span>{oauthLoading === 'github' ? 'Memuat...' : 'GitHub'}</span>
                </button>
              )}
            </div>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-white/10" />
              <span className="text-[11px] text-neutral-500">atau</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>
          </>
        )}

        <form
          onSubmit={handleSubmit}
          className={`${hasOAuth ? '' : mode === 'register' ? 'mt-4' : 'mt-5'} space-y-3.5`}
        >
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs text-neutral-300">Username</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="studio_blender"
                  className="mt-1.5 w-full rounded-xl border border-white/12 bg-[#131a15] px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-lime-400"
                />
              </div>

              {role === 'seller' && (
                <div>
                  <label className="block text-xs text-neutral-300">Nama Studio</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={60}
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Bali 3D Forge"
                    className="mt-1.5 w-full rounded-xl border border-white/12 bg-[#131a15] px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-lime-400"
                  />
                </div>
              )}
            </>
          )}

          <div>
            <label className="block text-xs text-neutral-300">Email</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              className="mt-1.5 w-full rounded-xl border border-white/12 bg-[#131a15] px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-lime-400"
            />
          </div>

          <div>
            <label className="block text-xs text-neutral-300">Kata Sandi</label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="mt-1.5 w-full rounded-xl border border-white/12 bg-[#131a15] px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-lime-400"
            />
          </div>

          <button
            type="submit"
            disabled={isBusy || isCoolingDown}
            className="mt-1 w-full rounded-xl bg-lime-400 py-2.5 text-sm font-semibold text-neutral-950 transition hover:bg-lime-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading
              ? 'Memproses...'
              : isCoolingDown
                ? `Tunggu ${cooldownSeconds} dtk`
                : mode === 'login'
                  ? 'Masuk'
                  : 'Daftar'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-neutral-400">
          {mode === 'login' ? 'Belum punya akun?' : 'Sudah punya akun?'}{' '}
          <button
            type="button"
            onClick={() => {
              setAuthError(null);
              setMode(mode === 'login' ? 'register' : 'login');
            }}
            className="font-semibold text-lime-300 hover:underline"
          >
            {mode === 'login' ? 'Daftar' : 'Masuk'}
          </button>
        </p>
      </div>
    </div>
  );
}
