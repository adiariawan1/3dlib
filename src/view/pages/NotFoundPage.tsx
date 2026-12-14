import { Link } from 'react-router-dom';
import { EmptyState } from '../component/EmptyState';

export function NotFoundPage() {
  return (
    <section className="mx-auto max-w-7xl px-6 py-24">
      <EmptyState
        title="Halaman Tidak Ditemukan"
        description="Alamat yang Anda buka tidak tersedia di 3DLib. Kembali ke katalog untuk menjelajahi aset Blender terbaru."
        action={
          <Link
            to="/"
            className="rounded-xl bg-lime-400 px-6 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-lime-300"
          >
            Kembali ke Beranda
          </Link>
        }
      />
    </section>
  );
}
