import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertCircle,
  ImagePlus,
  Layers,
  Loader2,
  Shield,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { cn } from '../utils/cn';

interface ImageStudioUploadProps {
  onFileSelected: (file: File) => void;
  onLoadSample: () => void;
  isLoading: boolean;
  isGeneratingSample: boolean;
  errorMessage: string | null;
  eyebrow: string;
  titlePrefix: string;
  titleAccent: string;
  subtitle: string;
  ctaLabel?: string;
  sampleLabel: string;
}

export function ImageStudioUpload({
  onFileSelected,
  onLoadSample,
  isLoading,
  isGeneratingSample,
  errorMessage,
  eyebrow,
  titlePrefix,
  titleAccent,
  subtitle,
  ctaLabel = 'Chọn tệp ảnh (.JPG, .PNG, .WEBP)',
  sampleLabel,
}: ImageStudioUploadProps) {
  const { role, activeLimits, dailyLimit, remainingDailyUses, openAuthModal } =
    useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragDepth = useRef(0);

  useEffect(() => {
    const onEnter = (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current += 1;
      setIsDragging(true);
    };
    const onOver = (e: DragEvent) => e.preventDefault();
    const onLeave = (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setIsDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current = 0;
      setIsDragging(false);
      const file = e.dataTransfer?.files?.[0];
      if (file) onFileSelected(file);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [onFileSelected]);

  const busy = isLoading || isGeneratingSample;

  return (
    <section className="bg-dot-pattern relative flex min-h-[calc(100vh-4rem)] flex-col items-center justify-center overflow-hidden px-4 py-12 sm:px-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-gradient-to-b from-rose-200/35 via-rose-100/15 to-transparent blur-3xl"
      />

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="relative z-10 mx-auto flex w-full max-w-3xl flex-col items-center text-center"
      >
        <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-rose-200/80 bg-white/90 px-3.5 py-1 text-xs font-semibold text-[#E5322D] shadow-xs">
          <Sparkles className="h-3.5 w-3.5" />
          <span>{eyebrow}</span>
        </div>

        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl sm:leading-[1.12]">
          {titlePrefix}{' '}
          <span className="bg-gradient-to-r from-[#E5322D] to-[#F43F5E] bg-clip-text text-transparent">
            {titleAccent}
          </span>
        </h1>

        <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
          {subtitle}
        </p>

        <motion.div
          animate={{ scale: isDragging ? 1.025 : 1 }}
          transition={{ type: 'spring', stiffness: 360, damping: 26 }}
          className={cn(
            'relative mt-9 w-full rounded-3xl border border-slate-200/80 bg-white/95 p-7 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.08)] backdrop-blur-sm transition-colors sm:p-11',
            isDragging &&
              'border-rose-300 bg-rose-50/75 shadow-[0_24px_60px_-15px_rgba(229,50,45,0.22)]'
          )}
        >
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-2 h-[calc(100%-16px)] w-[calc(100%-16px)] rounded-2xl"
          >
            <rect
              x="1"
              y="1"
              width="calc(100% - 2px)"
              height="calc(100% - 2px)"
              rx="18"
              ry="18"
              fill="none"
              stroke={isDragging ? '#E5322D' : '#CBD5E1'}
              strokeWidth={isDragging ? '2.5' : '1.75'}
              strokeDasharray="8 6"
              className={cn(isDragging && 'dropzone-ants-rect')}
            />
          </svg>

          <input
            ref={inputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onFileSelected(f);
              e.target.value = '';
            }}
          />

          <div className="relative z-10 flex flex-col items-center">
            <div
              className={cn(
                'mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border transition-all duration-200',
                isDragging
                  ? 'border-rose-300 bg-[#E5322D] text-white shadow-lg shadow-rose-500/30'
                  : 'border-rose-100 bg-rose-50 text-[#E5322D]'
              )}
            >
              {busy ? (
                <Loader2 className="h-7 w-7 animate-spin" />
              ) : (
                <ImagePlus className="h-7 w-7" />
              )}
            </div>

            <motion.button
              type="button"
              disabled={busy}
              whileHover={busy ? undefined : { y: -2, scale: 1.015 }}
              whileTap={busy ? undefined : { scale: 0.985 }}
              onClick={() => inputRef.current?.click()}
              className="inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(229,50,45,0.55)] transition-colors hover:bg-[#d32823] disabled:cursor-not-allowed disabled:opacity-60 sm:text-lg"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Đang xử lý ảnh...</span>
                </>
              ) : (
                <>
                  <ImagePlus className="h-5 w-5" />
                  <span>{ctaLabel}</span>
                </>
              )}
            </motion.button>

            <p className="mt-3.5 text-sm text-slate-500">
              {isDragging
                ? 'Thả tệp ảnh vào đây để xử lý ngay...'
                : 'Hỗ trợ .JPG, .JPEG, .PNG, .WEBP — Kéo và thả ảnh vào khung này'}
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={onLoadSample}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200/90 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 transition-all hover:border-rose-200 hover:bg-rose-50/70 hover:text-[#E5322D] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isGeneratingSample ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#E5322D]" />
                ) : (
                  <Sparkles className="h-4 w-4 text-[#E5322D]" />
                )}
                <span>{sampleLabel}</span>
              </button>
            </div>

            {/* Live Role Limit Hint */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 text-xs text-slate-500">
              <span>
                {role === 'admin'
                  ? 'Chế độ Quản trị viên: Không giới hạn dung lượng & lượt xử lý.'
                  : `${
                      role === 'member' ? 'Thành viên' : 'Chế độ Khách'
                    }: Tối đa ${activeLimits.maxFileSizeMB} MB • ${
                      dailyLimit === null
                        ? 'Không giới hạn lượt'
                        : `Còn ${remainingDailyUses}/${dailyLimit} lượt hôm nay`
                    }.`}
              </span>
              {role === 'guest' && (
                <button
                  type="button"
                  onClick={() => openAuthModal('register')}
                  className="cursor-pointer font-bold text-[#E5322D] hover:underline"
                >
                  Nâng hạn mức miễn phí
                </button>
              )}
            </div>

            <AnimatePresence>
              {errorMessage && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  className="mt-5 flex max-w-lg items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-left text-sm text-rose-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5322D]" />
                  <span>{errorMessage}</span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>

        <div className="mt-9 grid w-full max-w-2xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
          <div className="flex items-start gap-3 rounded-2xl border border-slate-200/70 bg-white/80 p-3.5 shadow-xs">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-800">Riêng tư 100%</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Ảnh xử lý ngay trên trình duyệt, không lưu trên máy chủ.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-slate-200/70 bg-white/80 p-3.5 shadow-xs">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-[#E5322D]">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-800">
                Thời gian thực
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Kéo thanh trượt tinh chỉnh và thấy kết quả ngay lập tức.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-slate-200/70 bg-white/80 p-3.5 shadow-xs">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-800">
                So sánh Trước / Sau
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Kéo thanh chia đôi kiểm chứng từng điểm ảnh rõ ràng.
              </p>
            </div>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
