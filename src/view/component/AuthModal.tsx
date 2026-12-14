import { useState, type FormEvent } from 'react';
import { loginUser, registerUser } from '../../lib/auth/auth.service';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

export function AuthModal({ isOpen, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<'buyer' | 'seller'>('buyer');
  const [storeName, setStoreName] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    try {
      if (mode === 'login') {
        await loginUser(email, password);
      } else {
        await registerUser({
          email,
          password,
          username,
          role,
          storeName: role === 'seller' ? storeName : undefined,
        });
      }
      await onSuccess();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan autentikasi');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="glass-panel relative w-full max-w-md rounded-3xl p-7">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-5 top-5 text-xs text-neutral-400 hover:text-white"
        >
          Tutup
        </button>

        <h3 className="text-2xl font-bold text-white">
          {mode === 'login' ? 'Masuk ke 3DLib.' : 'Buat Akun Baru'}
        </h3>
        <p className="mt-1 text-xs text-neutral-400">
          {mode === 'login'
            ? 'Akses pustaka unduhan 3D atau kelola studio kreator Anda.'
            : 'Bergabung sebagai kolektor aset atau penjual model Blender.'}
        </p>

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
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
                  className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none focus:border-lime-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRole('buyer')}
                  className={`rounded-xl border py-2 text-xs font-medium ${
                    role === 'buyer'
                      ? 'border-lime-400 bg-lime-400/15 text-lime-300'
                      : 'border-white/15 text-neutral-400'
                  }`}
                >
                  Pembeli (Buyer)
                </button>
                <button
                  type="button"
                  onClick={() => setRole('seller')}
                  className={`rounded-xl border py-2 text-xs font-medium ${
                    role === 'seller'
                      ? 'border-lime-400 bg-lime-400/15 text-lime-300'
                      : 'border-white/15 text-neutral-400'
                  }`}
                >
                  Kreator (Seller)
                </button>
              </div>

              {role === 'seller' && (
                <div>
                  <label className="block text-xs text-neutral-300">Nama Studio</label>
                  <input
                    type="text"
                    required
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Bali 3D Forge"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none focus:border-lime-400"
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
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none focus:border-lime-400"
            />
          </div>

          <div>
            <label className="block text-xs text-neutral-300">Kata Sandi</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none focus:border-lime-400"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-lime-400 py-2.5 text-sm font-bold text-neutral-950 transition hover:bg-lime-300 disabled:opacity-50"
          >
            {loading ? 'Memproses...' : mode === 'login' ? 'Masuk Sekarang' : 'Daftar Akun'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-neutral-400">
          {mode === 'login' ? 'Belum punya akun?' : 'Sudah terdaftar?'}{' '}
          <button
            type="button"
            onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
            className="font-semibold text-lime-300 hover:underline"
          >
            {mode === 'login' ? 'Daftar di sini' : 'Masuk'}
          </button>
        </p>
      </div>
    </div>
  );
}