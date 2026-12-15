import { useState, type FormEvent } from 'react';
import {
  requestSellerPayout,
  type SellerBalanceSummary,
} from '../../../lib/api/orders.api';
import { formatDateTime, formatRupiah, getErrorMessage } from '../../../lib/format';
import type { PayoutRequestRow } from '../../../types/database.types';
import {
  MIN_PAYOUT_AMOUNT,
  PAYOUT_STATUS_LABEL,
  PAYOUT_STATUS_STYLE,
} from '../constants';
import { EmptyState } from '../EmptyState';
import { GlassCard } from '../GlassCard';
import { StatCard } from '../StatCard';

interface PayoutSectionProps {
  sellerId: string;
  balance: SellerBalanceSummary | null;
  payouts: PayoutRequestRow[];
  loading: boolean;
  minPayoutAmount?: number;
  onRequested: () => void;
}

const inputClass =
  'w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none focus:border-lime-400';

const DECIMAL_AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

function sanitizeDecimalAmountInput(raw: string): string {
  const normalized = raw.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const dotIndex = normalized.indexOf('.');
  if (dotIndex === -1) return normalized;
  const intPart = normalized.slice(0, dotIndex) || '0';
  const decPart = normalized
    .slice(dotIndex + 1)
    .replace(/\./g, '')
    .slice(0, 2);
  return `${intPart}.${decPart}`;
}

function parseDecimalAmount(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '' || !DECIMAL_AMOUNT_PATTERN.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100) / 100;
}

export function PayoutSection({
  sellerId,
  balance,
  payouts,
  loading,
  minPayoutAmount = MIN_PAYOUT_AMOUNT,
  onRequested,
}: PayoutSectionProps) {
  const [amount, setAmount] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const available = balance?.availableBalance ?? 0;
  const effectiveMinPayout = Math.max(0, Number(minPayoutAmount));
  const canWithdraw = available > 0 && available >= effectiveMinPayout;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);

    const parsedAmount = parseDecimalAmount(amount);
    if (parsedAmount === null || parsedAmount < effectiveMinPayout) {
      setFeedback({
        type: 'error',
        text:
          effectiveMinPayout > 0
            ? `Minimal pencairan dana adalah ${formatRupiah(effectiveMinPayout)}.`
            : 'Nominal pencairan dana harus lebih dari 0.',
      });
      return;
    }
    if (parsedAmount > available) {
      setFeedback({
        type: 'error',
        text: `Nominal melebihi saldo tersedia (${formatRupiah(available)}).`,
      });
      return;
    }

    setSubmitting(true);
    try {
      await requestSellerPayout({
        sellerId,
        amount: parsedAmount,
        bankName,
        accountNumber,
        accountHolder,
      });
      setAmount('');
      setFeedback({
        type: 'success',
        text: 'Pengajuan pencairan dana berhasil dikirim dan menunggu persetujuan admin.',
      });
      onRequested();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getErrorMessage(err, 'Gagal mengirim pengajuan pencairan dana'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Saldo Tersedia"
          value={formatRupiah(available)}
          hint="Dapat ditarik sekarang"
          accent
          loading={loading && !balance}
        />
        <StatCard
          label="Sedang Diproses"
          value={formatRupiah(balance?.pendingPayoutAmount ?? 0)}
          hint="Menunggu transfer admin"
          loading={loading && !balance}
        />
        <StatCard
          label="Total Sudah Dicairkan"
          value={formatRupiah(balance?.totalWithdrawn ?? 0)}
          hint="Akumulasi transfer berhasil"
          loading={loading && !balance}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* FORM PENCAIRAN */}
        <GlassCard className="rounded-[28px] p-6 xl:col-span-5">
          <h2 className="text-lg font-bold text-white">Ajukan Tarik Saldo</h2>
          <p className="mt-1 text-xs text-neutral-400">
            Minimal penarikan {formatRupiah(effectiveMinPayout)}. Saldo otomatis diperbarui setelah pencairan selesai diproses.
          </p>

          {feedback && (
            <div
              className={`mt-4 rounded-2xl border p-3.5 text-xs ${
                feedback.type === 'success'
                  ? 'border-lime-400/35 bg-lime-400/10 text-lime-200'
                  : 'border-red-400/35 bg-red-500/10 text-red-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label className="font-medium text-neutral-300">Nominal Pencairan (IDR)</label>
                {canWithdraw && (
                  <button
                    type="button"
                    onClick={() => setAmount(sanitizeDecimalAmountInput(String(available)))}
                    className="text-lime-300 hover:underline"
                  >
                    Tarik Semua
                  </button>
                )}
              </div>
              <input
                type="text"
                inputMode="decimal"
                required
                autoComplete="off"
                value={amount}
                onChange={(e) => setAmount(sanitizeDecimalAmountInput(e.target.value))}
                placeholder={`Minimal ${formatRupiah(effectiveMinPayout)}`}
                disabled={!canWithdraw}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-neutral-300">
                Nama Bank / E-Wallet
              </label>
              <input
                type="text"
                required
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="Contoh: BCA, Mandiri, BNI, GoPay"
                disabled={!canWithdraw}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-neutral-300">
                Nomor Rekening / Akun
              </label>
              <input
                type="text"
                required
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="Masukkan nomor rekening tujuan"
                disabled={!canWithdraw}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-neutral-300">
                Nama Pemilik Rekening
              </label>
              <input
                type="text"
                required
                value={accountHolder}
                onChange={(e) => setAccountHolder(e.target.value)}
                placeholder="Sesuai buku tabungan"
                disabled={!canWithdraw}
                className={inputClass}
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !canWithdraw}
              className="w-full rounded-xl bg-lime-400 py-3 text-sm font-bold text-neutral-950 transition hover:bg-lime-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {!canWithdraw
                ? 'Saldo Belum Mencukupi'
                : submitting
                  ? 'Mengirim Pengajuan...'
                  : 'Kirim Pengajuan Pencairan'}
            </button>
          </form>
        </GlassCard>

        {/* RIWAYAT PENCAIRAN */}
        <GlassCard className="rounded-[28px] p-6 xl:col-span-7">
          <h2 className="text-lg font-bold text-white">Riwayat Pengajuan Pencairan</h2>
          <p className="mt-1 text-xs text-neutral-400">
            Pantau status pengajuan pencairan dana Anda.
          </p>

          {loading && payouts.length === 0 ? (
            <div className="mt-5 h-40 animate-pulse rounded-2xl bg-white/5" />
          ) : payouts.length === 0 ? (
            <div className="mt-6">
              <EmptyState
                className="max-w-none border-dashed bg-black/20 p-6 shadow-none"
                title="Belum Ada Pengajuan Pencairan"
                description="Setelah saldo bersih Anda mencukupi, ajukan penarikan melalui formulir di samping."
              />
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              {payouts.map((payout) => (
                <div
                  key={payout.id}
                  className="rounded-2xl border border-white/10 bg-black/25 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-base font-bold text-white">{formatRupiah(payout.amount)}</p>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${PAYOUT_STATUS_STYLE[payout.status]}`}
                    >
                      {PAYOUT_STATUS_LABEL[payout.status]}
                    </span>
                  </div>
                  <p className="mt-1.5 text-neutral-300">
                    {payout.bank_name} • {payout.account_number} (a.n. {payout.account_holder})
                  </p>
                  <div className="mt-2 flex flex-wrap justify-between gap-2 text-[11px] text-neutral-500">
                    <span>Diajukan: {formatDateTime(payout.created_at)}</span>
                    {payout.processed_at && (
                      <span>Diproses: {formatDateTime(payout.processed_at)}</span>
                    )}
                  </div>
                  {payout.admin_note && (
                    <p className="mt-2 rounded-xl bg-white/5 px-3 py-2 text-[11px] text-neutral-300">
                      Catatan Admin: {payout.admin_note}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
