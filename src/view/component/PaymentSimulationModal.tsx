import { useState } from 'react';
import { Link } from 'react-router-dom';
import { simulateOrderPayment } from '../../lib/api/orders.api';
import { formatRupiah, getErrorMessage } from '../../lib/format';
import type { OrderRow } from '../../types/database.types';
import { PAYMENT_SIMULATION_METHODS, type PaymentMethodOption } from './constants';
import type { SimulatedOrderTarget } from './types';

interface PaymentSimulationModalProps {
  order: SimulatedOrderTarget | null;
  onClose: () => void;
  onPaid: (paidOrder: OrderRow) => void;
}

function buildSimulatedCode(prefix: string, orderCode: string): string {
  const digits = orderCode.replace(/\D/g, '').slice(-10).padStart(10, '0');
  return `${prefix} ${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
}

function PaymentSimulationBody({
  order,
  onClose,
  onPaid,
}: {
  order: SimulatedOrderTarget;
  onClose: () => void;
  onPaid: (paidOrder: OrderRow) => void;
}) {
  const [method, setMethod] = useState<PaymentMethodOption>(PAYMENT_SIMULATION_METHODS[0]!);
  const [processing, setProcessing] = useState(false);
  const [paidOrder, setPaidOrder] = useState<OrderRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleConfirmSimulation = async () => {
    setError(null);
    setProcessing(true);
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 650));
      const updated = await simulateOrderPayment(order.id, `${method.label} (Simulasi)`);
      setPaidOrder(updated);
      onPaid(updated);
    } catch (err) {
      setError(getErrorMessage(err, 'Gagal memproses simulasi pembayaran'));
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
      <div className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/12 bg-[#101612] p-5 shadow-[0_32px_72px_-16px_rgba(0,0,0,0.92)] ring-1 ring-inset ring-white/[0.06] sm:p-7">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-lime-400/30 bg-lime-400/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-lime-300">
              <span className="h-1.5 w-1.5 rounded-full bg-lime-400" />
              Payment Gateway Simulasi
            </span>
            <h3 className="mt-2 text-lg font-bold text-white">
              {paidOrder ? 'Pembayaran Lunas' : 'Selesaikan Pembayaran'}
            </h3>
            <p className="mt-0.5 font-mono text-xs text-neutral-400">{order.orderCode}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 px-3 py-1 text-xs text-neutral-300 transition hover:bg-white/10 hover:text-white"
          >
            Tutup
          </button>
        </div>

        {paidOrder ? (
          <div className="mt-6 space-y-5 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-lime-400/40 bg-lime-400/15 text-lime-300">
              <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <p className="text-base font-semibold text-white">
                Transaksi {paidOrder.order_code} Terkonfirmasi
              </p>
              <p className="mt-1 text-xs leading-relaxed text-neutral-400">
                Status pesanan berubah menjadi <strong className="text-lime-300">PAID</strong>, saldo bersih penjual tercatat otomatis di buku besar, dan berkas <code className="text-lime-300">.blend</code> kini siap diunduh.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/30 p-4 text-left text-xs">
              <div className="flex justify-between py-1">
                <span className="text-neutral-400">Referensi</span>
                <span className="font-mono text-white">
                  {paidOrder.payment_gateway_ref ?? 'SIM-VERIFIED'}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-neutral-400">Metode</span>
                <span className="text-white">{paidOrder.payment_method ?? method.label}</span>
              </div>
              <div className="flex justify-between border-t border-white/10 pt-2">
                <span className="text-neutral-400">Total Dibayar</span>
                <span className="font-bold text-lime-300">
                  {formatRupiah(paidOrder.total_amount)}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5">
              <Link
                to="/library"
                onClick={onClose}
                className="rounded-xl bg-lime-400 px-5 py-2.5 text-xs font-bold text-neutral-950 transition hover:bg-lime-300"
              >
                Buka Pustaka &amp; Unduh .blend
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-white/15 px-5 py-2.5 text-xs text-neutral-300 hover:bg-white/10"
              >
                Selesai
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {/* RINGKASAN TAGIHAN */}
            <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/30 px-4 py-3.5">
              <div>
                <p className="text-[11px] text-neutral-400">
                  Total Tagihan {order.itemCount ? `(${order.itemCount} aset 3D)` : ''}
                </p>
                <p className="mt-0.5 text-2xl font-bold tracking-tight text-white">
                  {formatRupiah(order.totalAmount)}
                </p>
              </div>
              <span className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
                MENUNGGU BAYAR
              </span>
            </div>

            {/* PILIH METODE */}
            <div>
              <p className="mb-2 text-xs font-semibold text-neutral-300">
                Pilih Metode Pembayaran Simulasi
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {PAYMENT_SIMULATION_METHODS.map((option) => {
                  const selected = option.id === method.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setMethod(option)}
                      className={`rounded-2xl border p-3 text-left transition ${
                        selected
                          ? 'border-lime-400/70 bg-lime-400/10'
                          : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                      }`}
                    >
                      <p className="text-xs font-semibold text-white">{option.label}</p>
                      <p className="mt-0.5 text-[11px] text-neutral-400">{option.subtitle}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* PRATINJAU KODE BAYAR SIMULASI */}
            <div className="rounded-2xl border border-white/10 bg-black/25 p-4 text-xs">
              {method.id === 'qris' ? (
                <div className="flex items-center gap-4">
                  <div className="grid h-16 w-16 shrink-0 grid-cols-4 gap-1 rounded-xl bg-white p-2">
                    {[1, 1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1, 1, 0, 1, 1].map((cell, idx) => (
                      <span
                        key={idx}
                        className={`rounded-[2px] ${cell ? 'bg-neutral-900' : 'bg-transparent'}`}
                      />
                    ))}
                  </div>
                  <div>
                    <p className="font-semibold text-white">QRIS Simulasi 3DLib.</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">
                      Mode sandbox — klik tombol konfirmasi di bawah untuk mensimulasikan pembayaran lunas secara instan tanpa biaya nyata.
                    </p>
                  </div>
                </div>
              ) : (
                <div>
                  <p className="text-[11px] text-neutral-400">Kode Pembayaran / Virtual Account</p>
                  <p className="mt-1 font-mono text-sm font-bold tracking-wider text-lime-300">
                    {buildSimulatedCode(method.prefix, order.orderCode)}
                  </p>
                  <p className="mt-1 text-[11px] text-neutral-400">
                    Mode sandbox — klik tombol di bawah untuk mensimulasikan transfer berhasil.
                  </p>
                </div>
              )}
            </div>

            {error && (
              <div className="rounded-2xl border border-red-400/35 bg-red-500/10 p-3 text-xs text-red-200">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={processing}
              onClick={() => void handleConfirmSimulation()}
              className="w-full rounded-xl bg-lime-400 py-3 text-sm font-bold text-neutral-950 transition hover:bg-lime-300 disabled:opacity-60"
            >
              {processing ? 'Memverifikasi Pembayaran...' : 'Konfirmasi Pembayaran (Simulasi)'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function PaymentSimulationModal({
  order,
  onClose,
  onPaid,
}: PaymentSimulationModalProps) {
  if (!order) return null;

  return (
    <PaymentSimulationBody
      key={order.id}
      order={order}
      onClose={onClose}
      onPaid={onPaid}
    />
  );
}
