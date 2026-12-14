import type { ReactNode } from 'react';
import { GlassCard } from './GlassCard';

interface StatCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  accent?: boolean;
  loading?: boolean;
}

export function StatCard({ label, value, hint, accent = false, loading = false }: StatCardProps) {
  return (
    <GlassCard
      className={`rounded-3xl p-5 ${accent ? 'border-lime-400/35 bg-lime-400/[0.06]' : ''}`.trim()}
    >
      <p className={`text-xs ${accent ? 'text-lime-200' : 'text-neutral-400'}`}>{label}</p>
      {loading ? (
        <div className="mt-2 h-7 w-28 animate-pulse rounded-lg bg-white/10" />
      ) : (
        <p className="mt-1.5 text-2xl font-bold tracking-tight text-white">{value}</p>
      )}
      {hint && <div className="mt-1 text-[11px] text-neutral-400">{hint}</div>}
    </GlassCard>
  );
}
