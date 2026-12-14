import { useEffect, useState } from 'react';

interface LocalImagePreviewProps {
  file: File;
  alt: string;
  className?: string;
}

interface PreviewState {
  file: File;
  url: string;
}

export function LocalImagePreview({ file, alt, className = '' }: LocalImagePreviewProps) {
  const [preview, setPreview] = useState<PreviewState | null>(null);

  useEffect(() => {
    let cancelled = false;
    const url = URL.createObjectURL(file);
    Promise.resolve(url)
      .then((objectUrl) => {
        if (!cancelled) setPreview({ file, url: objectUrl });
      })
      .catch(() => {
        // URL objek lokal selalu tersedia; abaikan kegagalan teoretis
      });
    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const src = preview?.file === file ? preview.url : undefined;

  if (!src) {
    return <div className={`animate-pulse bg-white/10 ${className}`.trim()} aria-label={alt} />;
  }

  return <img src={src} alt={alt} className={className} />;
}
