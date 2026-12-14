import type { AssetRatingSummaryRow, AssetRow } from '../../../types/database.types';
import type { SellerLedgerDetail } from './useSellerStudio';

export interface MonthlyRevenuePoint {
  key: string;
  label: string;
  net: number;
  sales: number;
}

export interface TopAssetPoint {
  asset: AssetRow;
  sales: number;
  net: number;
}

function isSaleLedgerEntry(entryType: SellerLedgerDetail['entry_type']): boolean {
  return entryType === 'sale' || entryType === 'sale_income';
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function buildMonthlyRevenue(
  ledgers: SellerLedgerDetail[],
  months = 6,
  referenceDate: Date = new Date()
): MonthlyRevenuePoint[] {
  const points: MonthlyRevenuePoint[] = [];
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const date = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - offset, 1);
    points.push({
      key: monthKey(date),
      label: date.toLocaleDateString('id-ID', { month: 'short' }),
      net: 0,
      sales: 0,
    });
  }

  const byKey = new Map(points.map((point) => [point.key, point]));
  for (const entry of ledgers) {
    if (!isSaleLedgerEntry(entry.entry_type)) continue;
    const point = byKey.get(monthKey(new Date(entry.created_at)));
    if (point) {
      point.net += Number(entry.net_amount);
      point.sales += 1;
    }
  }
  return points;
}

export function buildTopAssets(
  ledgers: SellerLedgerDetail[],
  assets: AssetRow[],
  limit = 5
): TopAssetPoint[] {
  const assetMap = new Map(assets.map((asset) => [asset.id, asset]));
  const totals = new Map<string, TopAssetPoint>();

  for (const entry of ledgers) {
    if (!isSaleLedgerEntry(entry.entry_type)) continue;
    const assetId = entry.order_items?.asset_id;
    const asset = assetId ? assetMap.get(assetId) : undefined;
    if (!asset) continue;
    const current = totals.get(asset.id) ?? { asset, sales: 0, net: 0 };
    current.sales += 1;
    current.net += Number(entry.net_amount);
    totals.set(asset.id, current);
  }

  return [...totals.values()].sort((a, b) => b.net - a.net).slice(0, limit);
}

export function computeOverallRating(ratings: AssetRatingSummaryRow[]): {
  average: number;
  count: number;
} {
  const count = ratings.reduce((sum, row) => sum + Number(row.review_count), 0);
  if (count === 0) return { average: 0, count: 0 };
  const weighted = ratings.reduce(
    (sum, row) => sum + Number(row.average_rating) * Number(row.review_count),
    0
  );
  return { average: weighted / count, count };
}

export function buildLedgerCsv(
  ledgers: SellerLedgerDetail[],
  assetTitleById: Map<string, string>
): string {
  const header = ['Tanggal', 'Jenis', 'Aset', 'Bruto', 'Biaya Platform', 'Bersih', 'Keterangan'];
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const rows = ledgers.map((entry) => {
    const assetId = entry.order_items?.asset_id;
    return [
      new Date(entry.created_at).toISOString(),
      entry.entry_type,
      assetId ? (assetTitleById.get(assetId) ?? assetId) : '',
      String(entry.gross_amount),
      String(entry.platform_fee),
      String(entry.net_amount),
      entry.description ?? '',
    ]
      .map(escape)
      .join(',');
  });
  return [header.map(escape).join(','), ...rows].join('\n');
}
