import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileUp,
  Sparkles,
  Shield,
  Zap,
  Layers,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { cn } from '../utils/cn';
import { useAuth } from '../context/AuthContext';

interface HeroUploadProps {
  onFileSelected?: (file: File) => void;
  onFilesSelected?: (files: File[]) => void;
  onLoadSample: () => void;
  isLoading: boolean;
  isGeneratingSample: boolean;
  errorMessage: string | null;
  eyebrow?: string;
  titlePrefix?: string;
  titleAccent?: string;
  subtitle?: string;
  ctaLabel?: string;
  sampleLabel?: string;
  multiple?: boolean;
}

export function HeroUpload({
  onFileSelected,
  onFilesSelected,
  onLoadSample,
  isLoading,
  isGeneratingSample,
  errorMessage,
  eyebrow = 'Công cụ tách PDF thế hệ mới • Chuẩn xác từng trang',
  titlePrefix = 'Cắt & Tách file PDF',
  titleAccent = 'trực tuyến',
  subtitle = 'Tách một trang hoặc cả một bộ trang để chuyển đổi thành các file PDF độc lập chỉ trong vài giây. Nhanh chóng, chính xác và bảo mật.',
  ctaLabel = 'Chọn tệp PDF',
  sampleLabel = 'Dùng thử với file PDF mẫu (6 trang)',
  multiple = false,
}: HeroUploadProps) {
  const { role, activeLimits, dailyLimit, remainingDailyUses, openAuthModal } =
    useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragDepth = useRef(0);

  const emitFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    if (onFilesSelected) {
      onFilesSelected(files);
    } else if (onFileSelected && files[0]) {
      onFileSelected(files[0]);
    }
  };

  useEffect(() => {
    const handleDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current += 1;
      setIsDragging(true);
    };
    const handleDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const handleDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) {
        setIsDragging(false);
      }
    };
    const handleDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current = 0;
      setIsDragging(false);
      emitFiles(e.dataTransfer?.files ?? null);
    };

    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);

    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
    };
  });

  const busy = isLoading || isGeneratingSample;

  return (
    <section className="bg-dot-pattern relative flex min-h-[calc(100vh-4rem)] flex-col items-center justify-center overflow-hidden px-4 py-12 sm:px-6">
      {/* Soft radial glow accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-gradient-to-b from-rose-200/35 via-rose-100/15 to-transparent blur-3xl"
      />

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 mx-auto flex w-full max-w-3xl flex-col items-center text-center"
      >
        {/* Eyebrow Pill */}
        <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-rose-200/80 bg-white/90 px-3.5 py-1 text-xs font-semibold text-[#E5322D] shadow-xs backdrop-blur-xs">
          <Sparkles className="h-3.5 w-3.5" />
          <span>{eyebrow}</span>
        </div>

        {/* Hero Heading */}
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl sm:leading-[1.12]">
          {titlePrefix}{' '}
          <span className="bg-gradient-to-r from-[#E5322D] to-[#F43F5E] bg-clip-text text-transparent">
            {titleAccent}
          </span>
        </h1>

        <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
          {subtitle}
        </p>

        {/* Interactive Dropzone */}
        <motion.div
          animate={{
            scale: isDragging ? 1.025 : 1,
          }}
          transition={{ type: 'spring', stiffness: 360, damping: 26 }}
          className={cn(
            'relative mt-9 w-full rounded-3xl border border-slate-200/80 bg-white/95 p-7 sm:p-11 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.08)] backdrop-blur-sm transition-colors duration-200',
            isDragging && 'bg-rose-50/75 border-rose-300 shadow-[0_24px_60px_-15px_rgba(229,50,45,0.22)]'
          )}
        >
          {/* Animated dashed SVG border */}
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
            multiple={multiple}
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              emitFiles(e.target.files);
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
                <FileUp className="h-7 w-7" />
              )}
            </div>

            {/* Primary CTA Button */}
            <motion.button
              type="button"
              disabled={busy}
              whileHover={busy ? undefined : { y: -2, scale: 1.015 }}
              whileTap={busy ? undefined : { scale: 0.985 }}
              transition={{ type: 'spring', stiffness: 450, damping: 24 }}
              onClick={() => inputRef.current?.click()}
              className="inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(229,50,45,0.55)] transition-colors hover:bg-[#d32823] disabled:cursor-not-allowed disabled:opacity-60 sm:text-lg"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Đang tải tài liệu PDF...</span>
                </>
              ) : (
                <>
                  <FileUp className="h-5 w-5" />
                  <span>{ctaLabel}</span>
                </>
              )}
            </motion.button>

            <p className="mt-3.5 text-sm text-slate-500">
              {isDragging
                ? 'Thả tệp PDF vào đây để bắt đầu cắt ngay...'
                : 'Hoặc kéo và thả tệp PDF từ máy tính của bạn vào khung này'}
            </p>

            {/* Quick Sample PDF Button */}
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
                  : role === 'member'
                    ? `Thành viên: Tối đa ${activeLimits.maxFileSizeMB} MB • ${activeLimits.maxPagesPerPdf} trang/tệp • ${
                        dailyLimit === null
                          ? 'Không giới hạn lượt'
                          : `Còn ${remainingDailyUses}/${dailyLimit} lượt hôm nay`
                      }.`
                    : `Chế độ Khách: Tối đa ${activeLimits.maxFileSizeMB} MB • ${activeLimits.maxPagesPerPdf} trang/tệp • ${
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

            {/* Error Alert */}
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

        {/* Bottom SaaS Trust Features */}
        <div className="mt-9 grid w-full max-w-2xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
          <div className="flex items-start gap-3 rounded-2xl border border-slate-200/70 bg-white/80 p-3.5 shadow-xs backdrop-blur-xs">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-800">Bảo mật tuyệt đối</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                File không rời khỏi thiết bị của bạn.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-slate-200/70 bg-white/80 p-3.5 shadow-xs backdrop-blur-xs">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-[#E5322D]">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-800">Tốc độ tức thì</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                Xử lý mượt mà tài liệu 50–100+ trang.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-slate-200/70 bg-white/80 p-3.5 shadow-xs backdrop-blur-xs">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-800">Xem trước trực quan</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                Kiểm tra từng trang sắc nét trước khi xuất.
              </p>
            </div>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
