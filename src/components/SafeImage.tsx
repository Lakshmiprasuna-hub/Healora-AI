import { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { resolveBundledAssetUrl } from '../config/brand';

interface SafeImageProps {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SafeImage({
  src,
  fallbackSrc,
  alt,
  className = '',
  fallbackLabel,
}: SafeImageProps) {
  const resolvedPrimary = resolveBundledAssetUrl(src);
  const resolvedFallback = resolveBundledAssetUrl(fallbackSrc);
  const [useFallback, setUseFallback] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setUseFallback(false);
    setFailed(false);
  }, [resolvedPrimary, resolvedFallback]);

  const activeSrc = useFallback ? resolvedFallback : resolvedPrimary || resolvedFallback;

  if (!activeSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-sky-50 via-slate-100 to-teal-50 dark:from-slate-800 dark:via-slate-900 dark:to-slate-800 text-slate-500 dark:text-slate-400 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Building2 className="w-7 h-7 mb-1.5 opacity-60" />
        {fallbackLabel && <span className="text-xs px-3 text-center truncate max-w-full">{fallbackLabel}</span>}
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!useFallback && resolvedFallback && activeSrc !== resolvedFallback) {
          setUseFallback(true);
        } else {
          setFailed(true);
        }
      }}
      className={className}
    />
  );
}
