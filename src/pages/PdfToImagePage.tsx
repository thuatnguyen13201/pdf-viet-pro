import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PDFDocument } from 'pdf-lib';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  Download,
  FileText,
  FolderArchive,
  Image as ImageIcon,
  Layers,
  Loader2,
  RefreshCw,
  Square,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AppStage, PdfDocumentMeta } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import { loadPdfProxy, ThumbnailRenderQueue } from '../utils/pdfRenderer';
import {
  convertPdfToImages,
  downloadImagesAsZip,
  downloadSingleImage,
  type ConvertedImageItem,
  type ExportImageDpi,
  type ExportImageFormat,
} from '../utils/pdfToImage';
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

export function PdfToImagePage() {
  const { consumePendingFiles } = usePendingFiles();
  const {
    validateFiles,
    validatePageCount,
    validateBeforeProcess,
    recordSuccess,
  } = useUploadValidator('pdf-to-image');
  const filePickerRef = useRef<HTMLInputElement>(null);
  const pdfProxyRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [stage, setStage] = useState<AppStage>('upload');
  const [docMeta, setDocMeta] = useState<PdfDocumentMeta | null>(null);
  const [renderQueue, setRenderQueue] = useState<ThumbnailRenderQueue | null>(
    null
  );

  const [format, setFormat] = useState<ExportImageFormat>('jpg');
  const [dpi, setDpi] = useState<ExportImageDpi>(150);
  const [scopeMode, setScopeMode] = useState<'all' | 'selected'>('all');
  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set());
  const [zoomLevel, setZoomLevel] = useState(2);

  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [results, setResults] = useState<ConvertedImageItem[]>([]);
  const resultsRef = useRef<ConvertedImageItem[]>([]);
  resultsRef.current = results;

  const cleanupResults = useCallback(() => {
    resultsRef.current.forEach((r) => URL.revokeObjectURL(r.previewUrl));
  }, []);

  const cleanupDoc = useCallback(() => {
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
      cleanupDoc();
      cleanupResults();
    };
  }, [cleanupDoc, cleanupResults]);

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
        cleanupDoc();
        cleanupResults();
        pdfProxyRef.current = proxy;
        setRenderQueue(new ThumbnailRenderQueue(proxy));

        const baseName = fileName.replace(/\.pdf$/i, '') || 'Tai_lieu';
        setDocMeta({ fileName, baseName, fileSize, totalPages, bytes });
        setScopeMode('all');
        setSelectedPages(
          new Set(Array.from({ length: totalPages }, (_, i) => i + 1))
        );
        setResults([]);
        setStage('workspace');
      } catch (err) {
        console.error('PDF to Image load error:', err);
        setErrorMessage(
          'Không thể đọc tệp PDF này. Vui lòng kiểm tra định dạng hoặc mật khẩu tệp.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [cleanupDoc, cleanupResults, validatePageCount]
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
      console.error('Sample PDF to Image error:', err);
      setErrorMessage('Không thể tạo file PDF mẫu. Vui lòng thử lại.');
    } finally {
      setIsGeneratingSample(false);
    }
  }, [initializeFromBytes]);

  const allPages = useMemo(
    () =>
      docMeta
        ? Array.from({ length: docMeta.totalPages }, (_, i) => i + 1)
        : [],
    [docMeta]
  );

  const targetPages = useMemo(() => {
    if (!docMeta) return [];
    if (scopeMode === 'all') return allPages;
    return Array.from(selectedPages).sort((a, b) => a - b);
  }, [allPages, docMeta, scopeMode, selectedPages]);

  const handleTogglePage = (pageNum: number) => {
    if (!docMeta) return;
    if (scopeMode === 'all') {
      const next = new Set(allPages.filter((p) => p !== pageNum));
      setScopeMode('selected');
      setSelectedPages(next);
      return;
    }
    setSelectedPages((prev) => {
      const next = new Set(prev);
      if (next.has(pageNum)) next.delete(pageNum);
      else next.add(pageNum);
      return next;
    });
  };

  const handleQuickSelect = (mode: 'all' | 'none') => {
    setScopeMode('selected');
    if (mode === 'all') {
      setSelectedPages(new Set(allPages));
    } else {
      setSelectedPages(new Set());
    }
  };

  const handleConvert = async () => {
    if (!docMeta || targetPages.length === 0) return;
    if (!validateBeforeProcess()) return;
    cleanupResults();
    setStage('processing');
    setProgress(5);
    setStatusText('Đang chuẩn bị chuyển đổi sang ảnh...');
    try {
      const images = await convertPdfToImages(
        docMeta.bytes,
        docMeta.baseName,
        targetPages,
        format,
        dpi,
        (pct, text) => {
          setProgress(pct);
          setStatusText(text);
        }
      );
      setResults(images);
      recordSuccess(docMeta.fileName, docMeta.fileSize);
      setStage('done');
    } catch (err) {
      console.error('Convert PDF to Image error:', err);
      setErrorMessage('Đã xảy ra lỗi khi xuất ảnh từ PDF. Vui lòng thử lại.');
      setStage('workspace');
    }
  };

  const handleDownloadAll = async () => {
    if (results.length === 0) return;
    if (results.length === 1) {
      downloadSingleImage(results[0]);
      return;
    }
    try {
      setIsZipping(true);
      await downloadImagesAsZip(
        results,
        `${docMeta?.baseName || 'PDF_VIET_PRO'}_Anh_${format.toUpperCase()}.zip`
      );
    } finally {
      setIsZipping(false);
    }
  };

  const handleReset = () => {
    cleanupDoc();
    cleanupResults();
    setDocMeta(null);
    setResults([]);
    setErrorMessage(null);
    setStage('upload');
  };

  const gridColsClass = ZOOM_GRID_CLASSES[zoomLevel] ?? ZOOM_GRID_CLASSES[2];
  const isValid = targetPages.length > 0;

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
            key="p2i-upload"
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
              eyebrow="Xuất ảnh sắc nét 150–300 DPI • JPG & PNG"
              titlePrefix="Chuyển PDF sang"
              titleAccent="Ảnh JPG / PNG"
              subtitle="Xuất từng trang hoặc toàn bộ tài liệu PDF thành ảnh chất lượng cao ngay trên trình duyệt, tải lẻ hoặc đóng gói ZIP tiện lợi."
              ctaLabel="Chọn tệp PDF"
              sampleLabel="Dùng thử với file PDF mẫu (6 trang)"
            />
          </motion.div>
        )}

        {stage === 'workspace' && docMeta && renderQueue && (
          <motion.div
            key="p2i-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            {/* Left 70% Preview Grid */}
            <div className="flex w-full flex-col bg-slate-50/70 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-100">
                    <FileText className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {docMeta.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      <strong>{docMeta.totalPages} trang</strong> •{' '}
                      {formatBytes(docMeta.fileSize)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center rounded-xl border border-slate-200/90 bg-slate-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setZoomLevel((z) => Math.max(1, z - 1))}
                      disabled={zoomLevel <= 1}
                      aria-label="Zoom -"
                      className="inline-flex cursor-pointer items-center rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-40"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <div className="h-4 w-px bg-slate-200" />
                    <button
                      type="button"
                      onClick={() => setZoomLevel((z) => Math.min(4, z + 1))}
                      disabled={zoomLevel >= 4}
                      aria-label="Zoom +"
                      className="inline-flex cursor-pointer items-center rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-40"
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

              {/* Quick Select Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 bg-slate-100/70 px-4 py-2.5 sm:px-6">
                <p className="text-xs font-semibold text-slate-700">
                  {scopeMode === 'all'
                    ? `Sẽ xuất tất cả ${docMeta.totalPages} trang`
                    : `Đã chọn ${selectedPages.size} / ${docMeta.totalPages} trang để xuất ảnh`}
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleQuickSelect('all')}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
                  >
                    <CheckSquare className="h-3.5 w-3.5" />
                    <span>Chọn tất cả</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickSelect('none')}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-rose-300 hover:text-[#E5322D]"
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>Bỏ chọn</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 p-4 sm:p-6">
                <div className={cn('grid gap-4', gridColsClass)}>
                  {allPages.map((pageNumber) => {
                    const isSelected =
                      scopeMode === 'all' || selectedPages.has(pageNumber);
                    return (
                      <PageThumbnail
                        key={`p2i-${pageNumber}`}
                        pageNumber={pageNumber}
                        renderQueue={renderQueue}
                        rotation={0}
                        selectable
                        selected={isSelected}
                        onToggleSelect={handleTogglePage}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right 30% Settings Sidebar */}
            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <ImageIcon className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Cấu hình xuất Ảnh
                    </h2>
                    <p className="text-xs text-slate-500">
                      Chọn định dạng, độ phân giải và trang xuất
                    </p>
                  </div>
                </div>
              </div>

              <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
                {/* Format Toggle */}
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Định dạng ảnh
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
                    {(['jpg', 'png'] as const).map((fmt) => {
                      const active = format === fmt;
                      return (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setFormat(fmt)}
                          className={cn(
                            'relative cursor-pointer rounded-xl py-2.5 text-sm font-bold transition-colors',
                            active
                              ? 'text-slate-900'
                              : 'text-slate-500 hover:text-slate-800'
                          )}
                        >
                          {active && (
                            <motion.span
                              layoutId="p2i-format-pill"
                              transition={{
                                type: 'spring',
                                stiffness: 420,
                                damping: 32,
                              }}
                              className="absolute inset-0 rounded-xl bg-white shadow-xs ring-1 ring-slate-200/80"
                            />
                          )}
                          <span className="relative z-10">
                            {fmt.toUpperCase()}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quality / DPI */}
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Chất lượng ảnh
                  </p>

                  <button
                    type="button"
                    onClick={() => setDpi(150)}
                    className={cn(
                      'w-full cursor-pointer rounded-2xl border p-3.5 text-left transition-all',
                      dpi === 150
                        ? 'border-[#E5322D] bg-rose-50/40 ring-2 ring-rose-500/15'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-slate-900">
                        Tiêu chuẩn (150 DPI)
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                        Nhanh &amp; Gọn
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Phù hợp chia sẻ qua mạng xã hội, slide thuyết trình và web.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDpi(300)}
                    className={cn(
                      'w-full cursor-pointer rounded-2xl border p-3.5 text-left transition-all',
                      dpi === 300
                        ? 'border-[#E5322D] bg-rose-50/40 ring-2 ring-rose-500/15'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-slate-900">
                        Chất lượng cao (300 DPI)
                      </span>
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        Sắc nét in ấn
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Độ phân giải cao giữ rõ từng chi tiết chữ nhỏ và đồ họa.
                    </p>
                  </button>
                </div>

                {/* Page Selection Mode */}
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Phạm vi trang
                  </p>

                  <button
                    type="button"
                    onClick={() => {
                      setScopeMode('all');
                      setSelectedPages(new Set(allPages));
                    }}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-3 rounded-2xl border p-3.5 text-left transition-all',
                      scopeMode === 'all'
                        ? 'border-[#E5322D] bg-rose-50/40 ring-2 ring-rose-500/15'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    )}
                  >
                    <Layers className="h-4.5 w-4.5 shrink-0 text-[#E5322D]" />
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        Chuyển đổi tất cả các trang
                      </p>
                      <p className="text-xs text-slate-500">
                        Xuất toàn bộ {docMeta.totalPages} trang thành ảnh.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setScopeMode('selected')}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-3 rounded-2xl border p-3.5 text-left transition-all',
                      scopeMode === 'selected'
                        ? 'border-[#E5322D] bg-rose-50/40 ring-2 ring-rose-500/15'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    )}
                  >
                    <CheckSquare className="h-4.5 w-4.5 shrink-0 text-[#E5322D]" />
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        Chỉ chuyển đổi các trang đã chọn
                      </p>
                      <p className="text-xs text-slate-500">
                        Nhấp vào từng trang bên trái để chọn ({selectedPages.size}{' '}
                        trang).
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              <div className="border-t border-slate-200/80 bg-white p-4">
                {!isValid && (
                  <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5322D]" />
                    <span>Vui lòng chọn ít nhất 1 trang để xuất ảnh.</span>
                  </div>
                )}

                <motion.button
                  type="button"
                  disabled={!isValid}
                  whileHover={isValid ? { y: -1, scale: 1.01 } : undefined}
                  whileTap={isValid ? { scale: 0.99 } : undefined}
                  onClick={handleConvert}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-white shadow-[0_12px_28px_-8px_rgba(229,50,45,0.55)] transition-colors hover:bg-[#d32823] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
                >
                  <span className="flex items-center gap-2 text-base font-bold">
                    <ImageIcon className="h-4.5 w-4.5" />
                    <span>Chuyển sang Ảnh</span>
                    <ArrowRight className="h-4 w-4" />
                  </span>
                  <span className="rounded-xl bg-white/20 px-2.5 py-1 text-xs font-bold">
                    {targetPages.length} ảnh {format.toUpperCase()}
                  </span>
                </motion.button>
              </div>
            </aside>
          </motion.div>
        )}

        {stage === 'processing' && docMeta && (
          <motion.div
            key="p2i-processing"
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

        {stage === 'done' && (
          <motion.div
            key="p2i-done"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="bg-dot-pattern flex min-h-[calc(100vh-4rem)] items-start justify-center px-4 py-10 sm:py-12"
          >
            <div className="w-full max-w-4xl rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.1)] sm:p-10">
              <div className="flex flex-col items-center text-center">
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 20 }}
                  className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-emerald-50 text-emerald-500 ring-8 ring-emerald-50/70"
                >
                  <CheckCircle2 className="h-11 w-11 stroke-[2.2]" />
                </motion.div>

                <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
                  Xuất ảnh từ PDF thành công!
                </h1>
                <p className="mt-2 text-sm text-slate-600">
                  Đã tạo <strong>{results.length} ảnh</strong> định dạng{' '}
                  <strong>{format.toUpperCase()}</strong> ({dpi} DPI)
                </p>

                <motion.button
                  type="button"
                  disabled={isZipping}
                  whileHover={{ y: -2, scale: 1.015 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={handleDownloadAll}
                  className="mt-6 inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(229,50,45,0.5)] hover:bg-[#d32823] disabled:opacity-60"
                >
                  {isZipping ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : results.length > 1 ? (
                    <FolderArchive className="h-5 w-5" />
                  ) : (
                    <Download className="h-5 w-5" />
                  )}
                  <span>
                    {results.length > 1
                      ? 'Tải xuống tất cả (.ZIP)'
                      : `Tải xuống ${results[0]?.name ?? 'ảnh'}`}
                  </span>
                </motion.button>
              </div>

              {/* Image Gallery */}
              <div className="mt-8 border-t border-slate-100 pt-6">
                <p className="mb-4 text-xs font-bold uppercase tracking-wider text-slate-400">
                  Danh sách ảnh đã xuất ({results.length})
                </p>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                  {results.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2.5"
                    >
                      <div className="aspect-[210/297] overflow-hidden rounded-xl border border-slate-100 bg-white">
                        <img
                          src={item.previewUrl}
                          alt={item.name}
                          className="h-full w-full object-contain"
                        />
                      </div>
                      <p
                        className="mt-2 truncate text-xs font-bold text-slate-900"
                        title={item.name}
                      >
                        Trang {item.pageNumber}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {item.width}×{item.height} • {formatBytes(item.size)}
                      </p>
                      <button
                        type="button"
                        onClick={() => downloadSingleImage(item)}
                        className="mt-2 inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white py-1.5 text-xs font-semibold text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-[#E5322D]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Tải ảnh</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-7 flex flex-col-reverse items-center justify-between gap-3 border-t border-slate-100 pt-6 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setStage('workspace')}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Quay lại chỉnh sửa</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 sm:w-auto"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Chuyển tệp PDF khác</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
