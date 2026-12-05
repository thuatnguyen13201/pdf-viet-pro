import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import type { ThumbnailRenderQueue } from '../utils/pdfRenderer';
import { cn } from '../utils/cn';

interface PageThumbnailProps {
  pageNumber: number;
  renderQueue: ThumbnailRenderQueue;
  rotation: number;
  selectable?: boolean;
  selected?: boolean;
  dimmed?: boolean;
  onToggleSelect?: (pageNumber: number) => void;
}

export function PageThumbnail({
  pageNumber,
  renderQueue,
  rotation,
  selectable = false,
  selected = false,
  dimmed = false,
  onToggleSelect,
}: PageThumbnailProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [imageUrl, setImageUrl] = useState<string | undefined>(() =>
    renderQueue.getCached(pageNumber)
  );
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const cached = renderQueue.getCached(pageNumber);
    if (cached) {
      setImageUrl(cached);
      return;
    }

    const el = containerRef.current;
    if (!el) return;

    let cancelled = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          renderQueue
            .requestThumbnail(pageNumber)
            .then((url) => {
              if (!cancelled) setImageUrl(url);
            })
            .catch(() => {
              if (!cancelled) setHasError(true);
            });
        }
      },
      { rootMargin: '400px' }
    );

    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [pageNumber, renderQueue]);

  return (
    <motion.div
      ref={containerRef}
      whileHover={selectable ? { y: -2, scale: 1.015 } : { y: -1 }}
      whileTap={selectable ? { scale: 0.98 } : undefined}
      onClick={() => {
        if (selectable && onToggleSelect) {
          onToggleSelect(pageNumber);
        }
      }}
      role={selectable ? 'button' : undefined}
      tabIndex={selectable ? 0 : undefined}
      onKeyDown={(e) => {
        if (selectable && onToggleSelect && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onToggleSelect(pageNumber);
        }
      }}
      aria-pressed={selectable ? selected : undefined}
      aria-label={`Trang ${pageNumber}`}
      className={cn(
        'group relative flex flex-col items-center rounded-2xl border bg-white p-2.5 transition-all duration-150',
        selectable && 'cursor-pointer select-none',
        selected
          ? 'border-[#E5322D] ring-2 ring-rose-500/20 shadow-md shadow-rose-500/10'
          : 'border-slate-200/90 shadow-xs hover:border-slate-300 hover:shadow-sm',
        dimmed && 'opacity-55 grayscale-[35%]'
      )}
    >
      {/* Green Checkmark Badge in Extract Mode */}
      {selectable && (
        <motion.div
          initial={false}
          animate={{
            scale: selected ? 1 : 0.75,
            opacity: selected ? 1 : 0.35,
          }}
          transition={{ type: 'spring', stiffness: 500, damping: 28 }}
          className={cn(
            'absolute top-2 right-2 z-20 flex h-6 w-6 items-center justify-center rounded-full border shadow-xs transition-colors',
            selected
              ? 'border-emerald-500 bg-emerald-500 text-white'
              : 'border-slate-300 bg-white/95 text-transparent group-hover:border-slate-400'
          )}
        >
          <Check className="h-3.5 w-3.5 stroke-[3]" />
        </motion.div>
      )}

      {/* A4 Aspect Preview Canvas Frame */}
      <div className="relative flex aspect-[210/297] w-full items-center justify-center overflow-hidden rounded-xl border border-slate-100 bg-slate-50">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={`Xem trước trang ${pageNumber}`}
            loading="lazy"
            draggable={false}
            style={{
              transform: `rotate(${rotation}deg)${rotation % 180 !== 0 ? ' scale(0.7)' : ''}`,
            }}
            className="h-full w-full object-contain transition-transform duration-300"
          />
        ) : hasError ? (
          <div className="flex flex-col items-center justify-center p-3 text-center text-xs text-slate-400">
            <span>Không thể tải ảnh</span>
            <span className="mt-1 font-semibold text-slate-500">
              Trang {pageNumber}
            </span>
          </div>
        ) : (
          <div className="skeleton-shimmer h-full w-full" />
        )}
      </div>

      {/* Page Label */}
      <span
        className={cn(
          'mt-2 inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors',
          selected
            ? 'bg-rose-50 text-[#E5322D]'
            : 'text-slate-600 group-hover:text-slate-900'
        )}
      >
        Trang {pageNumber}
      </span>
    </motion.div>
  );
}
