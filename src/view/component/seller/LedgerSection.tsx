import { useState } from 'react';
import { formatDateTime, formatRupiah } from '../../../lib/format';
import type { AssetRow, LedgerEntryType } from '../../../types/database.types';
import { LEDGER_ENTRY_LABEL } from '../constants';
import { EmptyState } from '../EmptyState';
import { GlassCard } from '../GlassCard';
import { StatCard } from '../StatCard';
import { buildLedgerCsv } from './studioMetrics';
import type { SellerLedgerDetail } from './useSellerStudio';

interface LedgerSectionProps {
  ledgers: SellerLedgerDetail[];
  assets: AssetRow[];
  loading: boolean;
  platformFeePercent?: number;
}

type LedgerFilter = 'all' | 'sale' | 'payout' | 'refund' | 'adjustment';

const LEDGER_FILTER_OPTIONS: { id: LedgerFilter; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'sale', label: 'Penjualan' },
  { id: 'payout', label: 'Pencairan' },
  { id: 'refund', label: 'Refund' },
  { id: 'adjustment', label: 'Penyesuaian' },
];

const ENTRY_BADGE_STYLE: Record<LedgerEntryType, string> = {
  sale_income: 'bg-lime-400/15 text-lime-300',
  sale: 'bg-lime-400/15 text-lime-300',
  payout: 'bg-sky-400/15 text-sky-300',
  refund_deduction: 'bg-red-400/15 text-red-300',
  refund: 'bg-red-400/15 text-red-300',
  adjustment: 'bg-amber-400/15 text-amber-300',
};

function isSaleEntry(entryType: LedgerEntryType): boolean {
  return entryType === 'sale' || entryType === 'sale_income';
}

function matchesLedgerFilter(entryType: LedgerEntryType, filter: LedgerFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'sale') return isSaleEntry(entryType);
  if (filter === 'refund') return entryType === 'refund' || entryType === 'refund_deduction';
  return entryType === filter;
}

export function LedgerSection({
  ledgers,
  assets,
  loading,
  platformFeePercent = 10,
}: LedgerSectionProps) {
  const [filter, setFilter] = useState<LedgerFilter>('all');
  const feePercentLabel = Number(platformFeePercent).toLocaleString('id-ID', {
    maximumFractionDigits: 2,
  });

  const assetTitleById = new Map(assets.map((asset) => [asset.id, asset.title]));
  const filtered = ledgers.filter((entry) => matchesLedgerFilter(entry.entry_type, filter));

  const totalGrossSales = ledgers
    .filter((entry) => isSaleEntry(entry.entry_type))
    .reduce((sum, entry) => sum + Number(entry.gross_amount), 0);

  const totalPlatformFee = ledgers
    .filter((entry) => isSaleEntry(entry.entry_type))
    .reduce((sum, entry) => sum + Number(entry.platform_fee), 0);

  const ledgerNetBalance = ledgers.reduce((sum, entry) => sum + Number(entry.net_amount), 0);

  const handleExportCsv = () => {
    const csv = buildLedgerCsv(filtered, assetTitleById);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `3dlib-buku-besar-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Penjualan Bruto"
          value={formatRupiah(totalGrossSales)}
          hint="Total nilai sebelum biaya platform"
          loading={loading && ledgers.length === 0}
        />
        <StatCard
          label={`Biaya Platform (${feePercentLabel}%)`}
          value={formatRupiah(totalPlatformFee)}
          hint={`Potongan layanan platform ${feePercentLabel}%`}
          loading={loading && ledgers.length === 0}
        />
        <StatCard
          label="Saldo Buku Besar"
          value={formatRupiah(ledgerNetBalance)}
          hint="Akumulasi seluruh mutasi masuk & keluar"
          accent
          loading={loading && ledgers.length === 0}
        />
      </div>

      <GlassCard className="rounded-[28px] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">Buku Besar Transaksi</h2>
            <p className="mt-0.5 text-xs text-neutral-400">
              Riwayat pemasukan penjualan dan pencairan dana Anda.
            </p>
          </div>
          {filtered.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="rounded-xl border border-lime-400/40 bg-lime-400/10 px-4 py-2 text-xs font-semibold text-lime-300 transition hover:bg-lime-400/20"
            >
              Unduh CSV ({filtered.length})
            </button>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {LEDGER_FILTER_OPTIONS.map((option) => {
            const active = filter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setFilter(option.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-lime-400 text-neutral-950'
                    : 'bg-white/5 text-neutral-300 hover:bg-white/10'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        {loading && ledgers.length === 0 ? (
          <div className="mt-6 h-40 animate-pulse rounded-2xl bg-white/5" />
        ) : filtered.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              className="max-w-none border-dashed bg-black/20 p-6 shadow-none"
              title="Belum Ada Catatan Buku Besar"
              description="Mutasi penjualan dan pencairan dana akan otomatis muncul di sini saat pesanan pembeli selesai dibayar."
            />
          </div>
        ) : (
          <>
            {/* TAMPILAN KARTU MOBILE (< md) */}
            <div className="mt-5 space-y-3 md:hidden">
              {filtered.map((entry) => {
                const assetId = entry.order_items?.asset_id;
                const assetTitle = assetId ? assetTitleById.get(assetId) : undefined;
                const net = Number(entry.net_amount);
                return (
                  <div
                    key={entry.id}
                    className="rounded-2xl border border-white/10 bg-black/25 p-4 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${ENTRY_BADGE_STYLE[entry.entry_type]}`}
                      >
                        {LEDGER_ENTRY_LABEL[entry.entry_type]}
                      </span>
                      <span
                        className={`text-sm font-bold ${
                          net >= 0 ? 'text-lime-300' : 'text-red-300'
                        }`}
                      >
                        {net >= 0 ? `+${formatRupiah(net)}` : formatRupiah(net)}
                      </span>
                    </div>
                    {assetTitle && (
                      <p className="mt-2 font-semibold text-white">{assetTitle}</p>
                    )}
                    <p className="mt-0.5 text-neutral-400">
                      {entry.description || (assetTitle ? 'Penjualan aset 3D' : 'Mutasi saldo')}
                    </p>
                    <div className="mt-2.5 flex flex-wrap justify-between gap-2 border-t border-white/[0.08] pt-2 text-[11px] text-neutral-500">
                      <span>{formatDateTime(entry.created_at)}</span>
                      <span>
                        Bruto {formatRupiah(entry.gross_amount)}
                        {Number(entry.platform_fee) > 0
                          ? ` • Biaya -${formatRupiah(entry.platform_fee)}`
                          : ''}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* TABEL DESKTOP (>= md) */}
            <div className="mt-5 hidden overflow-x-auto md:block">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-neutral-400">
                    <th className="pb-3 pr-4">Tanggal</th>
                    <th className="pb-3 pr-4">Jenis</th>
                    <th className="pb-3 pr-4">Keterangan</th>
                    <th className="pb-3 pr-4 text-right">Bruto</th>
                    <th className="pb-3 pr-4 text-right">Biaya</th>
                    <th className="pb-3 text-right">Bersih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filtered.map((entry) => {
                    const assetId = entry.order_items?.asset_id;
                    const assetTitle = assetId ? assetTitleById.get(assetId) : undefined;
                    const net = Number(entry.net_amount);
                    return (
                      <tr key={entry.id} className="hover:bg-white/[0.02]">
                        <td className="whitespace-nowrap py-3.5 pr-4 text-neutral-300">
                          {formatDateTime(entry.created_at)}
                        </td>
                        <td className="whitespace-nowrap py-3.5 pr-4">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${ENTRY_BADGE_STYLE[entry.entry_type]}`}
                          >
                            {LEDGER_ENTRY_LABEL[entry.entry_type]}
                          </span>
                        </td>
                        <td className="py-3.5 pr-4">
                          {assetTitle && (
                            <p className="font-semibold text-white">{assetTitle}</p>
                          )}
                          <p className="text-neutral-400">
                            {entry.description || (assetTitle ? 'Penjualan aset 3D' : 'Mutasi saldo')}
                          </p>
                        </td>
                        <td className="whitespace-nowrap py-3.5 pr-4 text-right text-neutral-300">
                          {formatRupiah(entry.gross_amount)}
                        </td>
                        <td className="whitespace-nowrap py-3.5 pr-4 text-right text-neutral-400">
                          {Number(entry.platform_fee) > 0
                            ? `-${formatRupiah(entry.platform_fee)}`
                            : '—'}
                        </td>
                        <td
                          className={`whitespace-nowrap py-3.5 text-right font-bold ${
                            net >= 0 ? 'text-lime-300' : 'text-red-300'
                          }`}
                        >
                          {net >= 0 ? `+${formatRupiah(net)}` : formatRupiah(net)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </GlassCard>
    </div>
  );
}
