import { useState, type FormEvent } from 'react';

export function Footer() {
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubscribed(true);
    setEmail('');
  };

  return (
    <footer id="contact" className="mt-16 border-t border-white/10 bg-[#1c2219]">
      <div className="mx-auto max-w-7xl px-6 py-16">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-12">
          <div className="md:col-span-5">
            <div className="flex items-center gap-2.5 text-white">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-lime-400/40 bg-lime-400/15 text-lime-300">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
                  <path d="M12 22V12" />
                  <path d="M21 7l-9 5-9-5" />
                </svg>
              </span>
              <span className="text-2xl font-bold tracking-tight">3DLib.</span>
            </div>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-neutral-300">
              Platform distribusi aset 3D Blender terkurasi untuk seniman digital,
              studio animasi, dan pengembang gim independen.
            </p>
          </div>

          <div className="md:col-span-3">
            <h3 className="text-sm font-semibold text-white">Quick Link&apos;s</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-neutral-300">
              <li>
                <a href="#home" className="transition hover:text-white">
                  Home
                </a>
              </li>
              <li>
                <a href="#top-selling" className="transition hover:text-white">
                  Type&apos;s Of 3D Assets
                </a>
              </li>
              <li>
                <a href="#contact" className="transition hover:text-white">
                  Contact
                </a>
              </li>
              <li>
                <a href="#home" className="transition hover:text-white">
                  Privacy
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="text-sm font-semibold text-white">For Every Update.</h3>
            <form
              onSubmit={handleSubscribe}
              className="mt-4 flex items-center overflow-hidden rounded-xl border border-white/40 bg-transparent p-1"
            >
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter Email"
                className="w-full bg-transparent px-3 py-2 text-sm text-white placeholder-neutral-400 outline-none"
              />
              <button
                type="submit"
                className="shrink-0 rounded-lg bg-white px-4 py-2 text-xs font-bold tracking-wider text-neutral-950 transition hover:bg-lime-300"
              >
                SUBSCRIBE
              </button>
            </form>
            {subscribed && (
              <p className="mt-2 text-xs text-lime-400">
                Terima kasih, pembaruan aset 3D terbaru akan dikirim ke email Anda.
              </p>
            )}
          </div>
        </div>

        <div className="mt-14 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-8 text-xs text-neutral-400 sm:flex-row">
          <div className="flex items-center gap-6 font-semibold text-white">
            <a href="#contact" className="transition hover:text-lime-400">
              FB
            </a>
            <a href="#contact" className="transition hover:text-lime-400">
              TW
            </a>
            <a href="#contact" className="transition hover:text-lime-400">
              LI
            </a>
          </div>
          <p>3dlib &copy; all right reserve</p>
        </div>
      </div>
    </footer>
  );
}