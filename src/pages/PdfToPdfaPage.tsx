import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PDFDocument } from 'pdf-lib';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileCheck2,
  FileText,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AppStage, PdfDocumentMeta } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import { loadPdfProxy, ThumbnailRenderQueue } from '../utils/pdfRenderer';
import { triggerBytesDownload } from '../utils/pdfMerger';
import {
  convertPdfToPdfa,
  PDFA_PRESETS,
  type PdfaConformance,
  type PdfaConversionResult,
} from '../utils/pdfToPdfa';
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

export function PdfToPdfaPage() {
  const { consumePendingFiles } = usePendingFiles();
  const {
    validateFiles,
    validatePageCount,
    validateBeforeProcess,
    recordSuccess,
  } = useUploadValidator('pdf-to-pdfa');
  const filePickerRef = useRef<HTMLInputElement>(null);
  const pdfProxyRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [stage, setStage] = useState<AppStage>('upload');
  const [docMeta, setDocMeta] = useState<PdfDocumentMeta | null>(null);
  const [renderQueue, setRenderQueue] = useState<ThumbnailRenderQueue | null>(
    null
  );

  const [conformance, setConformance] = useState<PdfaConformance>('2b');
  const [titleInput, setTitleInput] = useState('');
  const [authorInput, setAuthorInput] = useState('PDF VIỆT PRO');
  const [zoomLevel, setZoomLevel] = useState(2);

  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [result, setResult] = useState<PdfaConversionResult | null>(null);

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

        const baseName = fileName.replace(/\.pdf$/i, '') || 'Tai_lieu';
        setDocMeta({ fileName, baseName, fileSize, totalPages, bytes });
        setTitleInput(baseName);
        setResult(null);
        setStage('workspace');
      } catch (err) {
        console.error('PDF/A load error:', err);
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
      console.error('Sample PDF/A error:', err);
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
    setStatusText('Đang chuẩn hóa tài liệu sang chuẩn lưu trữ PDF/A...');
    try {
      const res = await convertPdfToPdfa(
        docMeta.bytes,
        docMeta.baseName,
        conformance,
        { title: titleInput, author: authorInput },
        (pct, text) => {
          setProgress(pct);
          setStatusText(text);
        }
      );
      setResult(res);
      recordSuccess(docMeta.fileName, docMeta.fileSize);
      setStage('done');
    } catch (err) {
      console.error('PDF/A conversion error:', err);
      setErrorMessage('Đã xảy ra lỗi khi chuẩn hóa PDF/A.');
      setStage('workspace');
    }
  };

  const handleReset = () => {
    cleanupDoc();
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
            key="pdfa-upload"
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
              eyebrow="Chuẩn lưu trữ dài hạn ISO 19005 • XMP Metadata"
              titlePrefix="Chuyển PDF sang"
              titleAccent="chuẩn PDF/A"
              subtitle="Chuẩn hóa tệp PDF phục vụ lưu trữ lâu dài tại cơ quan nhà nước và doanh nghiệp theo tiêu chuẩn ISO 19005 (PDF/A-1b, 2b, 3b)."
              ctaLabel="Chọn tệp PDF"
              sampleLabel="Dùng thử với file PDF mẫu (6 trang)"
            />
          </motion.div>
        )}

        {stage === 'workspace' && docMeta && renderQueue && (
          <motion.div
            key="pdfa-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            <div className="flex w-full flex-col bg-slate-50/70 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                    <FileText className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {docMeta.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {docMeta.totalPages} trang • {formatBytes(docMeta.fileSize)}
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
                      key={`pdfa-${pageNumber}`}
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
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100 text-indigo-800">
                    <FileCheck2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Chuẩn lưu trữ PDF/A
                    </h2>
                    <p className="text-xs text-slate-500">
                      Chuẩn hóa XMP Metadata &amp; loại bỏ script động
                    </p>
                  </div>
                </div>
              </div>

              <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
                <div className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Chọn mức chuẩn ISO 19005
                  </p>
                  {PDFA_PRESETS.map((preset) => {
                    const active = conformance === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setConformance(preset.id)}
                        className={cn(
                          'w-full cursor-pointer rounded-2xl border p-3.5 text-left transition-all',
                          active
                            ? 'border-[#E5322D] bg-rose-50/40 ring-2 ring-rose-500/15'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-extrabold text-slate-900">
                            {preset.name}
                          </span>
                          {preset.recommended ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                              <Sparkles className="h-3 w-3" />
                              <span>Khuyên dùng</span>
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                              {preset.isoCode}
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                          {preset.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                  <p className="text-xs font-bold text-slate-800">
                    Siêu dữ liệu lưu trữ (XMP Metadata)
                  </p>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                      Tiêu đề tài liệu
                    </label>
                    <input
                      type="text"
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-[#E5322D]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                      Tác giả / Đơn vị lưu trữ
                    </label>
                    <input
                      type="text"
                      value={authorInput}
                      onChange={(e) => setAuthorInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-[#E5322D]"
                    />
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
                    <FileCheck2 className="h-4.5 w-4.5" />
                    <span>Chuẩn hóa sang PDF/A</span>
                    <ArrowRight className="h-4 w-4" />
                  </span>
                  <span className="rounded-xl bg-white/20 px-2.5 py-1 text-xs font-bold">
                    PDF/A-{conformance}
                  </span>
                </motion.button>
              </div>
            </aside>
          </motion.div>
        )}

        {stage === 'processing' && docMeta && (
          <motion.div
            key="pdfa-processing"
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
            key="pdfa-done"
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

              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-3 py-1 text-xs font-bold text-indigo-800">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>
                  Đạt chuẩn lưu trữ PDF/A-{result.conformance} ({result.isoCode})
                </span>
              </div>

              <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
                Chuẩn hóa PDF/A thành công!
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                {result.pageCount} trang • Dung lượng{' '}
                <strong>{formatBytes(result.size)}</strong>
              </p>

              {/* Archival Checks Summary */}
              <div className="mt-6 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4 text-left">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-emerald-800">
                  Xác nhận tiêu chuẩn lưu trữ dài hạn
                </p>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {result.checks.map((chk, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{chk}</span>
                    </li>
                  ))}
                </ul>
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
                  <span>Quay lại chỉnh sửa</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 sm:w-auto"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Chuẩn hóa tệp khác</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
