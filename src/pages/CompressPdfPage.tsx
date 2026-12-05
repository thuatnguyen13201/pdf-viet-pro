import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PDFDocument } from 'pdf-lib';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  Minimize2,
  RefreshCw,
  Sparkles,
  TrendingDown,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AppStage, PdfDocumentMeta } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import { loadPdfProxy, ThumbnailRenderQueue } from '../utils/pdfRenderer';
import { triggerBytesDownload } from '../utils/pdfMerger';
import {
  COMPRESSION_PRESETS,
  compressPdfDocument,
  type CompressionLevel,
  type CompressionResult,
} from '../utils/pdfCompressor';
import { generateSamplePdfBytes } from '../utils/samplePdf';
import { usePendingFiles } from '../context/PendingFileContext';
import { useUploadValidator } from '../hooks/useUploadValidator';
import { cn } from '../utils/cn';
import { HeroUpload } from '../components/HeroUpload';
import { PageThumbnail } from '../components/PageThumbnail';
import { ProcessingView } from '../components/ProcessingView';

const ZOOM_GRID_CLASSES: Record<number, string> = {
  1: 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6',
  2: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
  4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3',
};

export function CompressPdfPage() {
  const { consumePendingFiles } = usePendingFiles();
  const {
    validateFiles,
    validatePageCount,
    validateBeforeProcess,
    recordSuccess,
  } = useUploadValidator('compress');
  const filePickerRef = useRef<HTMLInputElement>(null);
  const pdfProxyRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [stage, setStage] = useState<AppStage>('upload');
  const [docMeta, setDocMeta] = useState<PdfDocumentMeta | null>(null);
  const [renderQueue, setRenderQueue] = useState<ThumbnailRenderQueue | null>(
    null
  );

  const [level, setLevel] = useState<CompressionLevel>('recommended');
  const [zoomLevel, setZoomLevel] = useState(2);
  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [result, setResult] = useState<CompressionResult | null>(null);

  const cleanupCurrent = useCallback(() => {
    setRenderQueue((prev) => {
      prev?.destroy();
      return null;
    });
    if (pdfProxyRef.current) {
      pdfProxyRef.current.destroy().catch(() => {});
      pdfProxyRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupCurrent();
    };
  }, [cleanupCurrent]);

  const initializeFromBytes = useCallback(
    async (bytes: Uint8Array, fileName: string, fileSize: number) => {
      setErrorMessage(null);
      setIsLoading(true);
      try {
        const pdfDoc = await PDFDocument.load(bytes);
        const totalPages = pdfDoc.getPageCount();
        if (totalPages < 1) {
          throw new Error('Tệp PDF không có trang nào.');
        }
        if (!validatePageCount(totalPages)) {
          return;
        }
        const proxy = await loadPdfProxy(bytes);
        cleanupCurrent();
        pdfProxyRef.current = proxy;
        setRenderQueue(new ThumbnailRenderQueue(proxy));

        const baseName = fileName.replace(/\.pdf$/i, '') || 'Tai_lieu';
        setDocMeta({
          fileName,
          baseName,
          fileSize,
          totalPages,
          bytes,
        });
        setResult(null);
        setStage('workspace');
      } catch (err) {
        console.error('Compress load error:', err);
        setErrorMessage(
          'Không thể đọc tệp PDF này. Vui lòng kiểm tra định dạng hoặc mật khẩu tệp.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [cleanupCurrent, validatePageCount]
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      const isPdf =
        file.type === 'application/pdf' ||
        file.name.toLowerCase().endsWith('.pdf');
      if (!isPdf) {
        setErrorMessage('Vui lòng chọn tệp có định dạng .PDF hợp lệ.');
        return;
      }
      if (!validateFiles([file])) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      await initializeFromBytes(bytes, file.name, file.size);
    },
    [initializeFromBytes, validateFiles]
  );

  useEffect(() => {
    const pending = consumePendingFiles();
    if (pending.length > 0) {
      handleFileSelected(pending[0]);
    }
  }, [consumePendingFiles, handleFileSelected]);

  const handleLoadSample = useCallback(async () => {
    setErrorMessage(null);
    setIsGeneratingSample(true);
    try {
      const bytes = await generateSamplePdfBytes();
      await initializeFromBytes(
        bytes,
        'PDF_VIET_PRO_Mau_6_Trang.pdf',
        bytes.byteLength
      );
    } catch (err) {
      console.error('Sample compress error:', err);
      setErrorMessage('Không thể tạo file PDF mẫu. Vui lòng thử lại.');
    } finally {
      setIsGeneratingSample(false);
    }
  }, [initializeFromBytes]);

  const handleCompress = async () => {
    if (!docMeta) return;
    if (!validateBeforeProcess()) return;
    setStage('processing');
    setProgress(5);
    setStatusText('Đang chuẩn bị nén tài liệu PDF...');

    try {
      const res = await compressPdfDocument(
        docMeta.bytes,
        docMeta.baseName,
        level,
        (pct, text) => {
          setProgress(pct);
          setStatusText(text);
        }
      );
      setResult(res);
      recordSuccess(docMeta.fileName, docMeta.fileSize);
      setStage('done');
    } catch (err) {
      console.error('Compress error:', err);
      setErrorMessage('Đã xảy ra lỗi khi nén tệp PDF. Vui lòng thử lại.');
      setStage('workspace');
    }
  };

  const handleResetToUpload = () => {
    cleanupCurrent();
    setDocMeta(null);
    setResult(null);
    setErrorMessage(null);
    setStage('upload');
  };

  const allPages = useMemo(
    () =>
      docMeta
        ? Array.from({ length: docMeta.totalPages }, (_, i) => i + 1)
        : [],
    [docMeta]
  );

  const gridColsClass = ZOOM_GRID_CLASSES[zoomLevel] ?? ZOOM_GRID_CLASSES[2];

  const compressedRatioWidth =
    result && result.originalSize > 0
      ? Math.max(
          8,
          Math.min(
            100,
            Math.round((result.compressedSize / result.originalSize) * 100)
          )
        )
      : 50;

  return (
    <>
      <input
        ref={filePickerRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileSelected(f);
          e.target.value = '';
        }}
      />

      <AnimatePresence mode="wait">
        {stage === 'upload' && (
          <motion.div
            key="cmp-upload"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <HeroUpload
              onFileSelected={handleFileSelected}
              onLoadSample={handleLoadSample}
              isLoading={isLoading}
              isGeneratingSample={isGeneratingSample}
              errorMessage={errorMessage}
              eyebrow="Tối ưu dung lượng • Giữ trọn độ sắc nét"
              titlePrefix="Nén & Giảm dung lượng"
              titleAccent="file PDF"
              subtitle="Giảm nhanh dung lượng tệp PDF ngay trên trình duyệt để gửi qua Zalo, Email hoặc tải lên cổng dịch vụ công mà không mất độ rõ."
              ctaLabel="Chọn tệp PDF cần nén"
              sampleLabel="Dùng thử với file PDF mẫu (6 trang)"
            />
          </motion.div>
        )}

        {stage === 'workspace' && docMeta && renderQueue && (
          <motion.div
            key="cmp-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            {/* Left 70%: Document Preview */}
            <div className="flex w-full flex-col bg-slate-50/70 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
                    <FileText className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {docMeta.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      <strong>{docMeta.totalPages} trang</strong> • Dung lượng
                      gốc:{' '}
                      <span className="font-bold text-slate-800">
                        {formatBytes(docMeta.fileSize)}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="inline-flex items-center rounded-xl border border-slate-200/90 bg-slate-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setZoomLevel((z) => Math.max(1, z - 1))}
                      disabled={zoomLevel <= 1}
                      aria-label="Zoom -"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-40"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <div className="h-4 w-px bg-slate-200" />
                    <button
                      type="button"
                      onClick={() => setZoomLevel((z) => Math.min(4, z + 1))}
                      disabled={zoomLevel >= 4}
                      aria-label="Zoom +"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-40"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => filePickerRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-rose-200 hover:text-[#E5322D]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Đổi file PDF khác</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 p-4 sm:p-6">
                <div className={cn('grid gap-4', gridColsClass)}>
                  {allPages.map((pageNumber) => (
                    <PageThumbnail
                      key={`cmp-p-${pageNumber}`}
                      pageNumber={pageNumber}
                      renderQueue={renderQueue}
                      rotation={0}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Right 30%: Compression Presets Sidebar */}
            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <Minimize2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Chọn mức độ nén
                    </h2>
                    <p className="text-xs text-slate-500">
                      Dung lượng gốc: {formatBytes(docMeta.fileSize)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="custom-scrollbar flex-1 space-y-3 overflow-y-auto p-5">
                {COMPRESSION_PRESETS.map((preset) => {
                  const active = level === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setLevel(preset.id)}
                      className={cn(
                        'w-full cursor-pointer rounded-2xl border p-4 text-left transition-all',
                        active
                          ? 'border-[#E5322D] bg-rose-50/40 ring-2 ring-rose-500/15 shadow-xs'
                          : 'border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'flex h-4 w-4 items-center justify-center rounded-full border',
                              active
                                ? 'border-[#E5322D] bg-[#E5322D]'
                                : 'border-slate-300 bg-white'
                            )}
                          >
                            {active && (
                              <span className="h-1.5 w-1.5 rounded-full bg-white" />
                            )}
                          </span>
                          <span className="text-sm font-extrabold text-slate-900">
                            {preset.title}
                          </span>
                        </div>

                        {preset.recommended ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                            <Sparkles className="h-3 w-3" />
                            <span>Khuyên dùng</span>
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                            {preset.estimatedBadge}
                          </span>
                        )}
                      </div>

                      <p className="mt-2 pl-6 text-xs leading-relaxed text-slate-600">
                        {preset.subtitle}
                      </p>
                    </button>
                  );
                })}

                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs leading-relaxed text-slate-500">
                  Mẹo: Các tài liệu chứa nhiều ảnh chụp/scan hoặc biểu đồ đồ họa
                  sẽ đạt tỷ lệ giảm dung lượng cao nhất khi nén.
                </div>
              </div>

              <div className="border-t border-slate-200/80 bg-white p-4">
                <motion.button
                  type="button"
                  whileHover={{ y: -1, scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={handleCompress}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-white shadow-[0_12px_28px_-8px_rgba(229,50,45,0.55)] transition-colors hover:bg-[#d32823]"
                >
                  <span className="flex items-center gap-2 text-base font-bold">
                    <Minimize2 className="h-4.5 w-4.5" />
                    <span>Nén PDF</span>
                    <ArrowRight className="h-4 w-4" />
                  </span>
                  <span className="rounded-xl bg-white/20 px-2.5 py-1 text-xs font-bold">
                    {docMeta.totalPages} trang
                  </span>
                </motion.button>
              </div>
            </aside>
          </motion.div>
        )}

        {stage === 'processing' && docMeta && (
          <motion.div
            key="cmp-processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProcessingView
              progress={progress}
              statusText={statusText}
              fileName={docMeta.fileName}
            />
          </motion.div>
        )}

        {stage === 'done' && result && (
          <motion.div
            key="cmp-done"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="bg-dot-pattern flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12"
          >
            <div className="w-full max-w-2xl rounded-3xl border border-slate-200/80 bg-white p-7 text-center shadow-[0_24px_60px_-15px_rgba(15,23,42,0.1)] sm:p-10">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 380, damping: 20 }}
                className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-emerald-50 text-emerald-500 ring-8 ring-emerald-50/70"
              >
                <CheckCircle2 className="h-11 w-11 stroke-[2.2]" />
              </motion.div>

              <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
                Nén file PDF thành công!
              </h1>

              {/* Visual Before / After Compression Comparison */}
              <div className="mt-6 rounded-3xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 via-white to-rose-50/40 p-5 text-left sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-xs">
                      <TrendingDown className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                        Hiệu quả tối ưu dung lượng
                      </p>
                      <p className="text-sm font-bold text-slate-900">
                        {result.savedPercent > 0
                          ? `Giảm ${result.savedPercent}% — Từ ${formatBytes(result.originalSize)} xuống còn ${formatBytes(result.compressedSize)}`
                          : `Tối ưu cấu trúc hoàn tất (${formatBytes(result.compressedSize)})`}
                      </p>
                    </div>
                  </div>

                  {result.savedPercent > 0 && (
                    <span className="rounded-2xl bg-emerald-500 px-3.5 py-1.5 text-lg font-extrabold text-white shadow-sm">
                      -{result.savedPercent}%
                    </span>
                  )}
                </div>

                {/* Comparison Bars */}
                <div className="mt-5 space-y-3">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600">
                      <span>Dung lượng ban đầu</span>
                      <span>{formatBytes(result.originalSize)}</span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200">
                      <div className="h-full w-full rounded-full bg-slate-400" />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs font-bold text-emerald-700">
                      <span>Dung lượng sau khi nén</span>
                      <span>{formatBytes(result.compressedSize)}</span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-emerald-100">
                      <motion.div
                        initial={{ width: '100%' }}
                        animate={{ width: `${compressedRatioWidth}%` }}
                        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => triggerBytesDownload(result.bytes, result.name)}
                className="mt-6 inline-flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(229,50,45,0.5)] hover:bg-[#d32823]"
              >
                <Download className="h-5 w-5" />
                <span>Tải xuống {result.name}</span>
              </motion.button>

              <div className="mt-6 flex flex-col-reverse items-center justify-between gap-3 border-t border-slate-100 pt-6 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setStage('workspace')}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Thử mức nén khác</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetToUpload}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 sm:w-auto"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Nén tệp PDF khác</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
