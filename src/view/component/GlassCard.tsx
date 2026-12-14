import type { ReactNode } from 'react';

interface GlassCardProps {
  children: ReactNode;
  className?: string;
  hoverable?: boolean;
}

export function GlassCard({
  children,
  className = '',
  hoverable = false,
}: GlassCardProps) {
  return (
    <div
      className={`glass-panel ${hoverable ? 'glass-panel-hover' : ''} ${className}`.trim()}
    >
      {children}
    </div>
  );
}