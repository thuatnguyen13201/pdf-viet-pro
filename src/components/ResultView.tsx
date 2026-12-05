import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Download,
  FileText,
  ArrowLeft,
  FolderArchive,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import type { SplitResultFile } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import { downloadAsZip, downloadSingleFile } from '../utils/pdfSplitter';

interface ResultViewProps {
  files: SplitResultFile[];
  onBackToEdit: () => void;
  onStartOver: () => void;
}

export function ResultView({
  files,
  onBackToEdit,
  onStartOver,
}: ResultViewProps) {
  const [isZipping, setIsZipping] = useState(false);
  const isMultiple = files.length > 1;
  const totalSize = files.reduce((acc, f) => acc + f.size, 0);

  const handlePrimaryDownload = async () => {
    if (files.length === 0) return;
    if (!isMultiple) {
      downloadSingleFile(files[0]);
      return;
    }
    try {
      setIsZipping(true);
      await downloadAsZip(files, 'PDF_VIET_PRO_Da_Cat.zip');
    } finally {
      setIsZipping(false);
    }
  };

  return (
    <div className="bg-dot-pattern flex min-h-[calc(100vh-4rem)] items-start justify-center px-4 py-10 sm:py-14">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-3xl rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.1)] sm:p-10"
      >
        {/* Success Header */}
        <div className="flex flex-col items-center text-center">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 380, damping: 20, delay: 0.05 }}
            className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-emerald-50 text-emerald-500 ring-8 ring-emerald-50/70"
          >
            <CheckCircle2 className="h-11 w-11 stroke-[2.2]" />
          </motion.div>

          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Tách file PDF thành công!
          </h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Đã tạo{' '}
            <span className="font-bold text-slate-900">{files.length}</span> tệp
            PDF đầu ra • Tổng dung lượng{' '}
            <span className="font-semibold text-slate-800">
              {formatBytes(totalSize)}
            </span>
          </p>

          {/* Primary Download CTA */}
          <motion.button
            type="button"
            disabled={isZipping}
            whileHover={{ y: -2, scale: 1.015 }}
            whileTap={{ scale: 0.985 }}
            transition={{ type: 'spring', stiffness: 450, damping: 24 }}
            onClick={handlePrimaryDownload}
            className="mt-7 inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(229,50,45,0.5)] transition-colors hover:bg-[#d32823] disabled:opacity-60"
          >
            {isZipping ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : isMultiple ? (
              <FolderArchive className="h-5 w-5" />
            ) : (
              <Download className="h-5 w-5" />
            )}
            <span>
              {isMultiple
                ? 'Tải xuống kết quả (.ZIP)'
                : 'Tải xuống kết quả (.PDF)'}
            </span>
          </motion.button>
        </div>

        {/* Individual Files List */}
        <div className="mt-8 border-t border-slate-100 pt-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
              Danh sách tệp thành phần ({files.length})
            </h2>
          </div>

          <div className="custom-scrollbar max-h-80 space-y-2.5 overflow-y-auto pr-1">
            {files.map((file, idx) => (
              <motion.div
                key={file.id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: Math.min(idx * 0.04, 0.3) }}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 transition-colors hover:border-slate-300 hover:bg-white sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-[#E5322D] ring-1 ring-rose-100">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {file.name}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {file.pageCount} trang ({file.pageSummary}) •{' '}
                      <span className="font-semibold text-slate-700">
                        {formatBytes(file.size)}
                      </span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => downloadSingleFile(file)}
                  className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition-all hover:border-rose-200 hover:bg-rose-50 hover:text-[#E5322D]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Tải xuống</span>
                </button>
              </motion.div>
            ))}
          </div>
        </div>

        {/* Secondary Navigation Buttons */}
        <div className="mt-7 flex flex-col-reverse items-center justify-between gap-3 border-t border-slate-100 pt-6 sm:flex-row">
          <button
            type="button"
            onClick={onBackToEdit}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Quay lại chỉnh sửa</span>
          </button>

          <button
            type="button"
            onClick={onStartOver}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 sm:w-auto"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Cắt tệp PDF khác</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}
