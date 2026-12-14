import { useState } from 'react';

interface StarRatingProps {
  value: number;
  onChange?: (value: number) => void;
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}

const SIZE_CLASS: Record<NonNullable<StarRatingProps['size']>, string> = {
  sm: 'h-3.5 w-3.5',
  md: 'h-5 w-5',
  lg: 'h-7 w-7',
};

function StarIcon({ fill, className }: { fill: number; className: string }) {
  const clipped = Math.max(0, Math.min(1, fill));
  return (
    <span className={`relative inline-block ${className}`}>
      <svg viewBox="0 0 24 24" className="absolute inset-0 h-full w-full text-white/15" fill="currentColor">
        <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" />
      </svg>
      <span className="absolute inset-0 overflow-hidden" style={{ width: `${clipped * 100}%` }}>
        <svg viewBox="0 0 24 24" className={`${className} text-lime-400`} fill="currentColor">
          <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" />
        </svg>
      </span>
    </span>
  );
}

export function StarRating({ value, onChange, size = 'md', label }: StarRatingProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const sizeClass = SIZE_CLASS[size];
  const displayValue = hovered ?? value;

  if (!onChange) {
    return (
      <span className="inline-flex items-center gap-0.5" aria-label={label ?? `Rating ${value} dari 5`}>
        {[1, 2, 3, 4, 5].map((star) => (
          <StarIcon key={star} fill={displayValue - (star - 1)} className={sizeClass} />
        ))}
      </span>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label={label ?? 'Pilih rating'}
      className="inline-flex items-center gap-1"
      onMouseLeave={() => setHovered(null)}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          aria-checked={value === star}
          aria-label={`${star} bintang`}
          onMouseEnter={() => setHovered(star)}
          onClick={() => onChange(star)}
          className="rounded transition hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-lime-400"
        >
          <StarIcon fill={displayValue >= star ? 1 : 0} className={sizeClass} />
        </button>
      ))}
    </div>
  );
}
