import { useCallback, useEffect, useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { cn } from '../utils/cn';

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeLabel?: string;
  afterLabel?: string;
  showCheckerboard?: boolean;
  afterBackgroundColor?: string;
  alt?: string;
  className?: string;
}

export function BeforeAfterSlider({
  beforeUrl,
  afterUrl,
  beforeLabel = 'Ảnh gốc (Trước)',
  afterLabel = 'Đã xử lý (Sau)',
  showCheckerboard = false,
  afterBackgroundColor = 'transparent',
  alt = 'So sánh ảnh trước và sau khi xử lý',
  className,
}: BeforeAfterSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(50);
  const [isDragging, setIsDragging] = useState(false);

  const updateFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    setPosition(Math.min(100, Math.max(0, pct)));
  }, []);

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: PointerEvent) => updateFromClientX(e.clientX);
    const onUp = () => setIsDragging(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isDragging, updateFromClientX]);

  return (
    <div className={cn('space-y-3', className)}>
      <div
        ref={containerRef}
        onPointerDown={(e) => {
          setIsDragging(true);
          updateFromClientX(e.clientX);
        }}
        role="slider"
        tabIndex={0}
        aria-label="Thanh trượt so sánh Trước và Sau"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(position)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setPosition((p) => Math.max(0, p - 4));
          if (e.key === 'ArrowRight') setPosition((p) => Math.min(100, p + 4));
        }}
        className={cn(
          'relative flex min-h-[340px] w-full cursor-ew-resize select-none items-center justify-center overflow-hidden rounded-3xl border border-slate-200/90 shadow-inner sm:min-h-[440px]',
          showCheckerboard && afterBackgroundColor === 'transparent'
            ? 'bg-checkerboard'
            : 'bg-slate-100'
        )}
        style={
          afterBackgroundColor !== 'transparent'
            ? { backgroundColor: afterBackgroundColor }
            : undefined
        }
      >
        {/* AFTER Layer (Right / Full underlying frame) */}
        <img
          src={afterUrl}
          alt={`${alt} — Sau`}
          draggable={false}
          className="max-h-[540px] w-full object-contain p-3 sm:p-5"
        />

        {/* BEFORE Layer (Left clipped overlay) */}
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden bg-slate-100"
          style={{
            clipPath: `inset(0 ${100 - position}% 0 0)`,
          }}
        >
          <img
            src={beforeUrl}
            alt={`${alt} — Trước`}
            draggable={false}
            className="max-h-[540px] w-full object-contain p-3 sm:p-5"
          />
        </div>

        {/* Labels */}
        <span className="pointer-events-none absolute top-3.5 left-3.5 z-10 rounded-full bg-slate-900/75 px-3 py-1 text-[11px] font-bold text-white backdrop-blur-xs">
          {beforeLabel}
        </span>
        <span className="pointer-events-none absolute top-3.5 right-3.5 z-10 rounded-full bg-[#E5322D]/90 px-3 py-1 text-[11px] font-bold text-white shadow-xs backdrop-blur-xs">
          {afterLabel}
        </span>

        {/* Divider Line & Grab Handle */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 z-20 w-0.5 bg-white shadow-[0_0_10px_rgba(15,23,42,0.45)]"
          style={{ left: `${position}%` }}
        >
          <div className="absolute top-1/2 left-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#E5322D] text-white shadow-lg">
            <MoveHorizontal className="h-4.5 w-4.5" />
          </div>
        </div>
      </div>

      {/* Quick View Switch Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-500">
          Kéo thanh chia đôi ở giữa để so sánh trực tiếp Trước / Sau
        </span>
        <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setPosition(100)}
            className="cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-100"
          >
            Xem ảnh gốc
          </button>
          <button
            type="button"
            onClick={() => setPosition(50)}
            className="cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold text-[#E5322D] hover:bg-rose-50"
          >
            50 / 50
          </button>
          <button
            type="button"
            onClick={() => setPosition(0)}
            className="cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-100"
          >
            Xem kết quả
          </button>
        </div>
      </div>
    </div>
  );
}
