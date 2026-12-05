import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { saveAs } from 'file-saver';
import { PDFDocument } from 'pdf-lib';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  Presentation,
  RefreshCw,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AppStage, PdfDocumentMeta } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import { loadPdfProxy, ThumbnailRenderQueue } from '../utils/pdfRenderer';
import {
  convertPdfToPptxBlob,
  type PptxAspectRatio,
  type PptxConvertMode,
} from '../utils/pdfToPptx';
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

export function PdfToPptxPage() {
  const { consumePendingFiles } = usePendingFiles();
  const {
    validateFiles,
    validatePageCount,
    validateBeforeProcess,
    recordSuccess,
  } = useUploadValidator('pdf-to-pptx');
  const filePickerRef = useRef<HTMLInputElement>(null);
  const pdfProxyRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [stage, setStage] = useState<AppStage>('upload');
  const [docMeta, setDocMeta] = useState<PdfDocumentMeta | null>(null);
  const [renderQueue, setRenderQueue] = useState<ThumbnailRenderQueue | null>(
    null
  );

  const [mode, setMode] = useState<PptxConvertMode>('visual');
  const [aspect, setAspect] = useState<PptxAspectRatio>('16x9');
  const [zoomLevel, setZoomLevel] = useState(2);

  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [pptxResult, setPptxResult] = useState<{
    name: string;
    blob: Blob;
    slideCount: number;
  } | null>(null);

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
    return () => cleanupDoc();
  }, [cleanupDoc]);

  const initializeFromBytes = useCallback(
    async (bytes: Uint8Array, fileName: string, fileSize: number) => {
      setErrorMessage(null);
      setIsLoading(true);
      try {
        const pdfDoc = await PDFDocument.load(bytes);
        const totalPages = pdfDoc.getPageCount();
        if (totalPages < 1) throw new Error('Tệp PDF không có trang nào.');
        if (!validatePageCount(totalPages)) return;

        const proxy = await loadPdfProxy(bytes);
        cleanupDoc();
        pdfProxyRef.current = proxy;
        setRenderQueue(new ThumbnailRenderQueue(proxy));

        const baseName = fileName.replace(/\.pdf$/i, '') || 'Trinh_chieu';
        setDocMeta({ fileName, baseName, fileSize, totalPages, bytes });
        setPptxResult(null);
        setStage('workspace');
      } catch (err) {
        console.error('PDF to PPTX load error:', err);
        setErrorMessage(
          'Không thể đọc tệp PDF này. Vui lòng kiểm tra định dạng hoặc mật khẩu.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [cleanupDoc, validatePageCount]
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
    if (pending.length > 0) handleFileSelected(pending[0]);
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
      console.error('Sample PDF to PPTX error:', err);
      setErrorMessage('Không thể tạo file PDF mẫu.');
    } finally {
      setIsGeneratingSample(false);
    }
  }, [initializeFromBytes]);

  const handleConvert = async () => {
    if (!docMeta) return;
    if (!validateBeforeProcess()) return;
    setStage('processing');
    setProgress(5);
    setStatusText('Đang chuẩn bị chuyển PDF sang PowerPoint...');
    try {
      const blob = await convertPdfToPptxBlob(
        docMeta.bytes,
        docMeta.baseName,
        { mode, aspect },
        (pct, text) => {
          setProgress(pct);
          setStatusText(text);
        }
      );
      setPptxResult({
        name: `${docMeta.baseName}.pptx`,
        blob,
        slideCount: docMeta.totalPages,
      });
      recordSuccess(docMeta.fileName, docMeta.fileSize);
      setStage('done');
    } catch (err) {
      console.error('PDF to PPTX error:', err);
      setErrorMessage('Đã xảy ra lỗi khi tạo tệp PowerPoint (.pptx).');
      setStage('workspace');
    }
  };

  const handleReset = () => {
    cleanupDoc();
    setDocMeta(null);
    setPptxResult(null);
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
            key="p2p-upload"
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
              eyebrow="Mỗi trang PDF thành 1 slide PowerPoint (.PPTX)"
              titlePrefix="Chuyển PDF sang"
              titleAccent="PowerPoint (.PPTX)"
              subtitle="Chuyển đổi nhanh tài liệu PDF thành bài thuyết trình PowerPoint chuẩn 16:9 hoặc 4:3, giữ nguyên bố cục trực quan hoặc văn bản chỉnh sửa."
              ctaLabel="Chọn tệp PDF"
              sampleLabel="Dùng thử với file PDF mẫu (6 trang)"
            />
          </motion.div>
        )}

        {stage === 'workspace' && docMeta && renderQueue && (
          <motion.div
            key="p2p-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            <div className="flex w-full flex-col bg-slate-50/70 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                    <FileText className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {docMeta.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      <strong>{docMeta.totalPages} trang</strong> →{' '}
                      {docMeta.totalPages} slide • {formatBytes(docMeta.fileSize)}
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

              <div className="flex-1 p-4 sm:p-6">
                <div className={cn('grid gap-4', gridColsClass)}>
                  {allPages.map((pageNumber) => (
                    <PageThumbnail
                      key={`p2p-${pageNumber}`}
                      pageNumber={pageNumber}
                      renderQueue={renderQueue}
                      rotation={0}
                    />
                  ))}
                </div>
              </div>
            </div>

            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                    <Presentation className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Cấu hình PowerPoint
                    </h2>
                    <p className="text-xs text-slate-500">
                      Tạo {docMeta.totalPages} slide .PPTX
                    </p>
                  </div>
                </div>
              </div>

              <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Chế độ chuyển đổi slide
                  </p>

                  <button
                    type="button"
                    onClick={() => setMode('visual')}
                    className={cn(
                      'w-full cursor-pointer rounded-2xl border p-3.5 text-left transition-all',
                      mode === 'visual'
                        ? 'border-[#E5322D] bg-rose-50/40 ring-2 ring-rose-500/15'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    )}
                  >
                    <p className="text-sm font-bold text-slate-900">
                      Giữ nguyên bố cục trực quan (Khuyên dùng)
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Đưa hình ảnh độ nét cao của từng trang PDF vào slide, giữ trọn
                      biểu đồ, màu sắc và font chữ gốc.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode('editable')}
                    className={cn(
                      'w-full cursor-pointer rounded-2xl border p-3.5 text-left transition-all',
                      mode === 'editable'
                        ? 'border-[#E5322D] bg-rose-50/40 ring-2 ring-rose-500/15'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    )}
                  >
                    <p className="text-sm font-bold text-slate-900">
                      Trích xuất văn bản chỉnh sửa (Editable Text)
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Chuyển chữ thành hộp văn bản PowerPoint để chỉnh sửa trực
                      tiếp (tự giữ ảnh nếu trang là ảnh scan).
                    </p>
                  </button>
                </div>

                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Tỷ lệ khung hình Slide
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAspect('16x9')}
                      className={cn(
                        'cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition-all',
                        aspect === '16x9'
                          ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      Màn hình rộng 16:9
                    </button>
                    <button
                      type="button"
                      onClick={() => setAspect('4x3')}
                      className={cn(
                        'cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition-all',
                        aspect === '4x3'
                          ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      Tiêu chuẩn 4:3
                    </button>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200/80 bg-white p-4">
                <motion.button
                  type="button"
                  whileHover={{ y: -1, scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={handleConvert}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-white shadow-[0_12px_28px_-8px_rgba(229,50,45,0.55)] hover:bg-[#d32823]"
                >
                  <span className="flex items-center gap-2 text-base font-bold">
                    <Presentation className="h-4.5 w-4.5" />
                    <span>Xuất file PowerPoint</span>
                    <ArrowRight className="h-4 w-4" />
                  </span>
                  <span className="rounded-xl bg-white/20 px-2.5 py-1 text-xs font-bold">
                    {docMeta.totalPages} slide
                  </span>
                </motion.button>
              </div>
            </aside>
          </motion.div>
        )}

        {stage === 'processing' && docMeta && (
          <motion.div
            key="p2p-processing"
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

        {stage === 'done' && pptxResult && (
          <motion.div
            key="p2p-done"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="bg-dot-pattern flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12"
          >
            <div className="w-full max-w-xl rounded-3xl border border-slate-200/80 bg-white p-8 text-center shadow-[0_24px_60px_-15px_rgba(15,23,42,0.1)] sm:p-10">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 380, damping: 20 }}
                className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-emerald-50 text-emerald-500 ring-8 ring-emerald-50/70"
              >
                <CheckCircle2 className="h-11 w-11 stroke-[2.2]" />
              </motion.div>

              <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
                Chuyển PDF sang PowerPoint thành công!
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Đã tạo bài thuyết trình gồm{' '}
                <strong>{pptxResult.slideCount} slide</strong> •{' '}
                <strong>{formatBytes(pptxResult.blob.size)}</strong>
              </p>

              <div className="mt-6 flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-left">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                  <Presentation className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {pptxResult.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    Tương thích Microsoft PowerPoint &amp; Google Slides
                  </p>
                </div>
              </div>

              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => saveAs(pptxResult.blob, pptxResult.name)}
                className="mt-6 inline-flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(229,50,45,0.5)] hover:bg-[#d32823]"
              >
                <Download className="h-5 w-5" />
                <span>Tải xuống {pptxResult.name}</span>
              </motion.button>

              <div className="mt-6 flex flex-col-reverse items-center justify-between gap-3 border-t border-slate-100 pt-6 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setStage('workspace')}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Quay lại chỉnh sửa</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 sm:w-auto"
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
