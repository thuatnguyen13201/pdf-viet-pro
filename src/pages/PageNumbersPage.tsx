import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PDFDocument } from 'pdf-lib';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  FileText,
  Hash,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type { AppStage, PdfDocumentMeta } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import { loadPdfProxy, ThumbnailRenderQueue } from '../utils/pdfRenderer';
import { triggerBytesDownload } from '../utils/pdfMerger';
import {
  applyPageNumbersToPdf,
  formatPageNumberLabel,
  resolveEffectivePosition,
  type GridPosition,
  type PageNumberFormat,
  type PageNumberMode,
  type PageNumberResult,
} from '../utils/pdfPageNumbers';
import { generateSamplePdfBytes } from '../utils/samplePdf';
import { usePendingFiles } from '../context/PendingFileContext';
import { useUploadValidator } from '../hooks/useUploadValidator';
import { cn } from '../utils/cn';
import { HeroUpload } from '../components/HeroUpload';
import { PageThumbnail } from '../components/PageThumbnail';
import { ProcessingView } from '../components/ProcessingView';

const GRID_POSITIONS: Array<{ id: GridPosition; label: string }> = [
  { id: 'top-left', label: 'Trên-Trái' },
  { id: 'top-center', label: 'Trên-Giữa' },
  { id: 'top-right', label: 'Trên-Phải' },
  { id: 'middle-left', label: 'Giữa-Trái' },
  { id: 'middle-center', label: 'Chính giữa' },
  { id: 'middle-right', label: 'Giữa-Phải' },
  { id: 'bottom-left', label: 'Dưới-Trái' },
  { id: 'bottom-center', label: 'Dưới-Giữa' },
  { id: 'bottom-right', label: 'Dưới-Phải' },
];

const COLOR_SWATCHES = [
  { hex: '#0F172A', label: 'Đen' },
  { hex: '#475569', label: 'Xám đậm' },
  { hex: '#E5322D', label: 'Đỏ san hô' },
  { hex: '#1D4ED8', label: 'Xanh dương' },
];

function getOverlayPositionClass(pos: GridPosition): string {
  switch (pos) {
    case 'top-left':
      return 'top-3 left-3';
    case 'top-center':
      return 'top-3 left-1/2 -translate-x-1/2';
    case 'top-right':
      return 'top-3 right-3';
    case 'middle-left':
      return 'top-1/2 left-3 -translate-y-1/2';
    case 'middle-center':
      return 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2';
    case 'middle-right':
      return 'top-1/2 right-3 -translate-y-1/2';
    case 'bottom-left':
      return 'bottom-3 left-3';
    case 'bottom-center':
      return 'bottom-3 left-1/2 -translate-x-1/2';
    case 'bottom-right':
      return 'bottom-3 right-3';
  }
}

export function PageNumbersPage() {
  const { consumePendingFiles } = usePendingFiles();
  const {
    validateFiles,
    validatePageCount,
    validateBeforeProcess,
    recordSuccess,
  } = useUploadValidator('page-numbers');
  const filePickerRef = useRef<HTMLInputElement>(null);
  const pdfProxyRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [stage, setStage] = useState<AppStage>('upload');
  const [docMeta, setDocMeta] = useState<PdfDocumentMeta | null>(null);
  const [renderQueue, setRenderQueue] = useState<ThumbnailRenderQueue | null>(
    null
  );

  const [mode, setMode] = useState<PageNumberMode>('single');
  const [position, setPosition] = useState<GridPosition>('bottom-center');
  const [format, setFormat] = useState<PageNumberFormat>('page-n');
  const [startFromPage, setStartFromPage] = useState(1);
  const [firstNumber, setFirstNumber] = useState(1);
  const [fontSize, setFontSize] = useState(12);
  const [colorHex, setColorHex] = useState('#0F172A');

  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [result, setResult] = useState<PageNumberResult | null>(null);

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
        setStartFromPage(1);
        setFirstNumber(1);
        setResult(null);
        setStage('workspace');
      } catch (err) {
        console.error('Page numbers load error:', err);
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
      console.error('Sample page numbers error:', err);
      setErrorMessage('Không thể tạo file PDF mẫu.');
    } finally {
      setIsGeneratingSample(false);
    }
  }, [initializeFromBytes]);

  const handleApply = async () => {
    if (!docMeta) return;
    if (!validateBeforeProcess()) return;
    setStage('processing');
    setProgress(5);
    setStatusText('Đang chuẩn bị đánh số trang PDF...');
    try {
      const res = await applyPageNumbersToPdf(
        docMeta.bytes,
        docMeta.baseName,
        {
          mode,
          position,
          format,
          startFromPage,
          firstNumber,
          fontSize,
          colorHex,
        },
        (pct, text) => {
          setProgress(pct);
          setStatusText(text);
        }
      );
      setResult(res);
      recordSuccess(docMeta.fileName, docMeta.fileSize);
      setStage('done');
    } catch (err) {
      console.error('Apply page numbers error:', err);
      setErrorMessage('Đã xảy ra lỗi khi đánh số trang PDF.');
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
            key="pn-upload"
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
              eyebrow="Định vị 9 ô trực quan • Trang đơn hoặc Trang sách đối diện"
              titlePrefix="Đánh số trang"
              titleAccent="file PDF"
              subtitle="Thêm số trang tự động với vị trí, phông chữ, màu sắc và định dạng tùy chọn — xem trước trực tiếp vị trí số trên từng trang PDF."
              ctaLabel="Chọn tệp PDF"
              sampleLabel="Dùng thử với file PDF mẫu (6 trang)"
            />
          </motion.div>
        )}

        {stage === 'workspace' && docMeta && renderQueue && (
          <motion.div
            key="pn-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            {/* Left 70%: Live Interactive Preview Grid */}
            <div className="flex w-full flex-col bg-slate-50/70 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                    <Hash className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {docMeta.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      Xem trước vị trí đánh số trực tiếp • {docMeta.totalPages} trang
                    </p>
                  </div>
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

              <div className="flex-1 p-4 sm:p-6">
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  {allPages.map((pageNum) => {
                    const label = formatPageNumberLabel(
                      pageNum,
                      docMeta.totalPages,
                      {
                        mode,
                        position,
                        format,
                        startFromPage,
                        firstNumber,
                        fontSize,
                        colorHex,
                      }
                    );
                    const effPos = resolveEffectivePosition(
                      position,
                      mode,
                      pageNum
                    );

                    return (
                      <div key={`pn-${pageNum}`} className="relative">
                        <PageThumbnail
                          pageNumber={pageNum}
                          renderQueue={renderQueue}
                          rotation={0}
                        />
                        {label && (
                          <div
                            className={cn(
                              'pointer-events-none absolute z-30 rounded-md bg-white/85 px-2 py-0.5 font-bold shadow-xs ring-1 ring-slate-200/70 backdrop-blur-[1px]',
                              getOverlayPositionClass(effPos)
                            )}
                            style={{
                              color: colorHex,
                              fontSize: `${Math.max(10, Math.round(fontSize * 0.72))}px`,
                            }}
                          >
                            {label}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right 30%: Settings Sidebar */}
            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-5">
                <h2 className="text-base font-extrabold text-slate-900">
                  Cấu hình đánh số trang
                </h2>
                <p className="text-xs text-slate-500">
                  Mọi thay đổi hiển thị ngay trên lưới xem trước
                </p>
              </div>

              <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
                {/* Page Mode */}
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Chế độ trang
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setMode('single')}
                      className={cn(
                        'cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition-all',
                        mode === 'single'
                          ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      Trang đơn
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('facing')}
                      className={cn(
                        'cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition-all',
                        mode === 'facing'
                          ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      Trang đối diện (sách)
                    </button>
                  </div>
                </div>

                {/* 9-cell Position Picker */}
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Vị trí hiển thị (9 ô)
                  </p>
                  <div className="mx-auto grid max-w-[220px] grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                    {GRID_POSITIONS.map((cell) => {
                      const active = position === cell.id;
                      return (
                        <button
                          key={cell.id}
                          type="button"
                          title={cell.label}
                          aria-label={cell.label}
                          onClick={() => setPosition(cell.id)}
                          className={cn(
                            'flex h-11 cursor-pointer items-center justify-center rounded-xl border transition-all',
                            active
                              ? 'border-[#E5322D] bg-[#E5322D] text-white shadow-xs'
                              : 'border-slate-200 bg-white hover:border-rose-300'
                          )}
                        >
                          <span
                            className={cn(
                              'h-2.5 w-2.5 rounded-full',
                              active ? 'bg-white' : 'bg-slate-300'
                            )}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Format */}
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Định dạng số trang
                  </p>
                  <div className="space-y-1.5">
                    {[
                      { id: 'number' as const, label: 'Chỉ số (1, 2, 3)' },
                      { id: 'page-n' as const, label: 'Có chữ (Trang 1, Trang 2)' },
                      {
                        id: 'page-n-of-m' as const,
                        label: `Đầy đủ (Trang 1 / ${docMeta.totalPages})`,
                      },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFormat(opt.id)}
                        className={cn(
                          'w-full cursor-pointer rounded-xl border px-3.5 py-2 text-left text-xs font-bold transition-all',
                          format === opt.id
                            ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Start page & First number */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Đánh từ trang
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={docMeta.totalPages}
                      value={startFromPage}
                      onChange={(e) =>
                        setStartFromPage(
                          Math.max(
                            1,
                            Math.min(
                              docMeta.totalPages,
                              Number(e.target.value) || 1
                            )
                          )
                        )
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-900 outline-none focus:border-[#E5322D]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Số bắt đầu
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={firstNumber}
                      onChange={(e) =>
                        setFirstNumber(Math.max(1, Number(e.target.value) || 1))
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-900 outline-none focus:border-[#E5322D]"
                    />
                  </div>
                </div>

                {/* Font size & color */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-700">
                    <span>Cỡ chữ</span>
                    <span className="text-[#E5322D]">{fontSize} pt</span>
                  </div>
                  <input
                    type="range"
                    min={9}
                    max={24}
                    value={fontSize}
                    onChange={(e) => setFontSize(Number(e.target.value))}
                    className="w-full accent-[#E5322D]"
                  />
                </div>

                <div>
                  <p className="mb-2 text-xs font-bold text-slate-700">Màu chữ</p>
                  <div className="flex items-center gap-2.5">
                    {COLOR_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() => setColorHex(sw.hex)}
                        className={cn(
                          'flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 transition-transform',
                          colorHex === sw.hex
                            ? 'scale-110 border-[#E5322D]'
                            : 'border-white ring-1 ring-slate-300'
                        )}
                        style={{ backgroundColor: sw.hex }}
                      >
                        {colorHex === sw.hex && (
                          <Check className="h-3.5 w-3.5 text-white" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200/80 bg-white p-4">
                <motion.button
                  type="button"
                  whileHover={{ y: -1, scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={handleApply}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-white shadow-[0_12px_28px_-8px_rgba(229,50,45,0.55)] hover:bg-[#d32823]"
                >
                  <span className="flex items-center gap-2 text-base font-bold">
                    <Hash className="h-4.5 w-4.5" />
                    <span>Đánh số trang</span>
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
            key="pn-processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProcessingView
              progress={progress}
              statusText={statusText}
              fileName={docMeta.fileName}
              title="PDF VIỆT PRO đang đánh số trang tài liệu..."
            />
          </motion.div>
        )}

        {stage === 'done' && result && (
          <motion.div
            key="pn-done"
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
                Đánh số trang PDF thành công!
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                {result.pageCount} trang • Dung lượng{' '}
                <strong>{formatBytes(result.size)}</strong>
              </p>

              <div className="mt-6 flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-left">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {result.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    Đã đánh số theo đúng vị trí bạn chọn
                  </p>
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
                  <span>Quay lại chỉnh sửa</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 sm:w-auto"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Chọn tệp PDF khác</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
