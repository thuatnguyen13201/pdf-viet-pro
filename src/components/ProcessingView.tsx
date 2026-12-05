import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clock, Cpu, Loader2 } from 'lucide-react';

interface ProcessingViewProps {
  progress: number;
  statusText: string;
  fileName: string;
  title?: string;
}

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ProcessingView({
  progress,
  statusText,
  fileName,
  title = 'PDF VIỆT PRO đang xử lý tài liệu của bạn...',
}: ProcessingViewProps) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    setElapsedSeconds(0);
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const clampedProgress = Math.max(0, Math.min(100, progress));

  return (
    <div className="bg-dot-pattern flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-lg rounded-3xl border border-slate-200/80 bg-white p-8 text-center shadow-[0_24px_60px_-15px_rgba(15,23,42,0.1)] sm:p-10"
      >
        {/* Active Spinner Ring + Live Pulse Badge */}
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-rose-200/80 bg-rose-50/70 px-3 py-1 text-xs font-bold text-[#E5322D]">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#E5322D] opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#E5322D]" />
          </span>
          <span>Đang xử lý cục bộ...</span>
        </div>

        <div className="relative mx-auto mb-6 flex h-20 w-20 items-center justify-center">
          <div className="absolute inset-0 animate-spin rounded-full border-[3px] border-rose-100 border-t-[#E5322D]" />
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-50 text-[#E5322D]">
            <Cpu className="h-7 w-7" />
          </div>
        </div>

        <h2 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
          {title}
        </h2>
        <p className="mt-2 truncate text-sm font-medium text-slate-500">
          {fileName}
        </p>

        {/* Progress Bar with Continuous Sheen Wave & Elapsed Timer */}
        <div className="mt-7">
          <div className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold">
            <span className="flex min-w-0 items-center gap-1.5 text-left text-slate-700">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#E5322D]" />
              <span className="truncate">{statusText}</span>
            </span>

            <span className="flex shrink-0 items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">
                <Clock className="h-3 w-3" />
                {formatElapsed(elapsedSeconds)}
              </span>
              <span className="font-extrabold text-[#E5322D]">
                {clampedProgress}%
              </span>
            </span>
          </div>

          <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-100 p-0.5 ring-1 ring-slate-200/70">
            <motion.div
              className="progress-sheen relative h-full overflow-hidden rounded-full bg-gradient-to-r from-[#E5322D] to-[#F43F5E]"
              initial={{ width: '0%' }}
              animate={{ width: `${clampedProgress}%` }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
            />
          </div>
        </div>

        {/* Reassuring Wait Notices */}
        <AnimatePresence mode="wait">
          {elapsedSeconds >= 8 ? (
            <motion.div
              key="long-wait-notice"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-5 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-4 py-3 text-xs leading-relaxed font-medium text-amber-800"
            >
              Tệp có dung lượng hoặc số trang lớn nên mất thêm ít giây. Tiến trình
              vẫn đang hoạt động bình thường, vui lòng không đóng tab...
            </motion.div>
          ) : elapsedSeconds >= 3 ? (
            <motion.div
              key="medium-wait-notice"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-5 rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3 text-xs leading-relaxed font-medium text-slate-600"
            >
              Tài liệu đang được xử lý cục bộ trên trình duyệt, vui lòng chờ trong
              giây lát và không đóng tab...
            </motion.div>
          ) : (
            <motion.p
              key="short-wait-notice"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="mt-6 text-xs text-slate-400"
            >
              Toàn bộ quá trình diễn ra cục bộ trên trình duyệt của bạn.
            </motion.p>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
