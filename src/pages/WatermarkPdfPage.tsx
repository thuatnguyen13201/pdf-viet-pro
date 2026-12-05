import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PDFDocument } from 'pdf-lib';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  ImagePlus,
  RefreshCw,
  Sparkles,
  Stamp,
  Type,
  Upload,
} from 'lucide-react';
import type { AppStage, PdfDocumentMeta } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import { loadPdfProxy, ThumbnailRenderQueue } from '../utils/pdfRenderer';
import { triggerBytesDownload } from '../utils/pdfMerger';
import {
  applyWatermarkToPdf,
  generateSampleLogoDataUrl,
  type WatermarkLayout,
  type WatermarkResult,
  type WatermarkType,
} from '../utils/pdfWatermark';
import { generateSamplePdfBytes } from '../utils/samplePdf';
import { usePendingFiles } from '../context/PendingFileContext';
import { useUploadValidator } from '../hooks/useUploadValidator';
import { cn } from '../utils/cn';
import { HeroUpload } from '../components/HeroUpload';
import { ProcessingView } from '../components/ProcessingView';

const WATERMARK_COLORS = [
  { hex: '#E5322D', label: 'Đỏ san hô' },
  { hex: '#0F172A', label: 'Đen xám' },
  { hex: '#1D4ED8', label: 'Xanh dương' },
  { hex: '#059669', label: 'Xanh ngọc' },
];

export function WatermarkPdfPage() {
  const { consumePendingFiles } = usePendingFiles();
  const {
    validateFiles,
    validatePageCount,
    validateBeforeProcess,
    recordSuccess,
  } = useUploadValidator('watermark-pdf');
  const filePickerRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const pdfProxyRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [stage, setStage] = useState<AppStage>('upload');
  const [docMeta, setDocMeta] = useState<PdfDocumentMeta | null>(null);
  const [renderQueue, setRenderQueue] = useState<ThumbnailRenderQueue | null>(
    null
  );
  const [previewPage, setPreviewPage] = useState(1);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [wmType, setWmType] = useState<WatermarkType>('text');
  const [text, setText] = useState('BẢN QUYỀN PDF VIỆT PRO');
  const [textColorHex, setTextColorHex] = useState('#E5322D');
  const [fontSize, setFontSize] = useState(34);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(() =>
    generateSampleLogoDataUrl()
  );
  const [imageScalePct, setImageScalePct] = useState(42);
  const [angleDeg, setAngleDeg] = useState(-45);
  const [opacityPct, setOpacityPct] = useState(35);
  const [layout, setLayout] = useState<WatermarkLayout>('center');

  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [result, setResult] = useState<WatermarkResult | null>(null);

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

  useEffect(() => {
    if (!renderQueue || !docMeta) return;
    let cancelled = false;
    setPreviewUrl(renderQueue.getCached(previewPage) ?? null);
    renderQueue.requestThumbnail(previewPage).then((url) => {
      if (!cancelled) setPreviewUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [renderQueue, docMeta, previewPage]);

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
        setPreviewPage(1);
        setResult(null);
        setStage('workspace');
      } catch (err) {
        console.error('Watermark load error:', err);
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
      console.error('Sample watermark error:', err);
      setErrorMessage('Không thể tạo file PDF mẫu.');
    } finally {
      setIsGeneratingSample(false);
    }
  }, [initializeFromBytes]);

  const handleLogoUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleApply = async () => {
    if (!docMeta) return;
    if (wmType === 'text' && !text.trim()) return;
    if (wmType === 'image' && !imageDataUrl) return;
    if (!validateBeforeProcess()) return;

    setStage('processing');
    setProgress(5);
    setStatusText('Đang chuẩn bị chèn Watermark...');
    try {
      const res = await applyWatermarkToPdf(
        docMeta.bytes,
        docMeta.baseName,
        {
          type: wmType,
          text,
          textColorHex,
          fontSize,
          imageDataUrl,
          imageScalePct,
          angleDeg,
          opacityPct,
          layout,
        },
        (pct, textMsg) => {
          setProgress(pct);
          setStatusText(textMsg);
        }
      );
      setResult(res);
      recordSuccess(docMeta.fileName, docMeta.fileSize);
      setStage('done');
    } catch (err) {
      console.error('Apply watermark error:', err);
      setErrorMessage('Đã xảy ra lỗi khi chèn Watermark vào PDF.');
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

  const isValid =
    wmType === 'text' ? text.trim().length > 0 : Boolean(imageDataUrl);

  const tileCenters = [
    { left: '20%', top: '18%' },
    { left: '50%', top: '18%' },
    { left: '80%', top: '18%' },
    { left: '20%', top: '50%' },
    { left: '50%', top: '50%' },
    { left: '80%', top: '50%' },
    { left: '20%', top: '82%' },
    { left: '50%', top: '82%' },
    { left: '80%', top: '82%' },
  ];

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
      <input
        ref={logoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLogoUpload(f);
          e.target.value = '';
        }}
      />

      <AnimatePresence mode="wait">
        {stage === 'upload' && (
          <motion.div
            key="wm-upload"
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
              eyebrow="Đóng dấu Chữ hoặc Logo • Xem trước thời gian thực"
              titlePrefix="Chèn Watermark"
              titleAccent="bản quyền PDF"
              subtitle="Bảo vệ tài liệu bằng chữ hoặc logo chìm. Tùy chỉnh góc xoay, độ mờ Opacity, màu sắc và chế độ lặp lưới trực tiếp trên bản xem trước."
              ctaLabel="Chọn tệp PDF"
              sampleLabel="Dùng thử với file PDF mẫu (6 trang)"
            />
          </motion.div>
        )}

        {stage === 'workspace' && docMeta && (
          <motion.div
            key="wm-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            {/* Left 70%: Large Live Interactive Preview */}
            <div className="flex w-full flex-col bg-slate-100/80 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pink-50 text-pink-600">
                    <Stamp className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {docMeta.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      Xem trước Watermark trực tiếp • Trang {previewPage} /{' '}
                      {docMeta.totalPages}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1">
                    <button
                      type="button"
                      disabled={previewPage <= 1}
                      onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
                      className="cursor-pointer rounded-lg p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="px-2 text-xs font-bold text-slate-800">
                      Trang {previewPage}/{docMeta.totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={previewPage >= docMeta.totalPages}
                      onClick={() =>
                        setPreviewPage((p) =>
                          Math.min(docMeta.totalPages, p + 1)
                        )
                      }
                      className="cursor-pointer rounded-lg p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => filePickerRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-rose-200 hover:text-[#E5322D]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Đổi file khác</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-1 items-center justify-center p-4 sm:p-8">
                <div className="relative aspect-[210/297] w-full max-w-[480px] overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-lg">
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt={`Trang ${previewPage}`}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="skeleton-shimmer h-full w-full" />
                  )}

                  {/* Real-time Watermark Overlay */}
                  <div className="pointer-events-none absolute inset-0 overflow-hidden">
                    {layout === 'center' ? (
                      <div
                        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap select-none"
                        style={{
                          opacity: opacityPct / 100,
                          transform: `translate(-50%, -50%) rotate(${angleDeg}deg)`,
                        }}
                      >
                        {wmType === 'text' ? (
                          <span
                            className="font-extrabold tracking-wide"
                            style={{
                              color: textColorHex,
                              fontSize: `${Math.round(fontSize * 0.78)}px`,
                            }}
                          >
                            {text || 'PDF VIỆT PRO'}
                          </span>
                        ) : (
                          imageDataUrl && (
                            <img
                              src={imageDataUrl}
                              alt="Logo Watermark"
                              style={{ width: `${imageScalePct * 4.2}px` }}
                              className="h-auto object-contain"
                            />
                          )
                        )}
                      </div>
                    ) : (
                      tileCenters.map((pos, idx) => (
                        <div
                          key={idx}
                          className="absolute whitespace-nowrap select-none"
                          style={{
                            left: pos.left,
                            top: pos.top,
                            opacity: opacityPct / 100,
                            transform: `translate(-50%, -50%) rotate(${angleDeg}deg)`,
                          }}
                        >
                          {wmType === 'text' ? (
                            <span
                              className="font-extrabold"
                              style={{
                                color: textColorHex,
                                fontSize: `${Math.round(fontSize * 0.48)}px`,
                              }}
                            >
                              {text || 'PDF VIỆT PRO'}
                            </span>
                          ) : (
                            imageDataUrl && (
                              <img
                                src={imageDataUrl}
                                alt="Logo Watermark"
                                style={{ width: `${imageScalePct * 2.2}px` }}
                                className="h-auto object-contain"
                              />
                            )
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Right 30%: Watermark Controls */}
            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-4">
                <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setWmType('text')}
                    className={cn(
                      'relative flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold',
                      wmType === 'text'
                        ? 'text-slate-900'
                        : 'text-slate-500 hover:text-slate-800'
                    )}
                  >
                    {wmType === 'text' && (
                      <motion.span
                        layoutId="wm-type-tab"
                        className="absolute inset-0 rounded-xl bg-white shadow-xs ring-1 ring-slate-200/80"
                      />
                    )}
                    <Type className="relative z-10 h-4 w-4 text-[#E5322D]" />
                    <span className="relative z-10">Chèn chữ (Text)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setWmType('image')}
                    className={cn(
                      'relative flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold',
                      wmType === 'image'
                        ? 'text-slate-900'
                        : 'text-slate-500 hover:text-slate-800'
                    )}
                  >
                    {wmType === 'image' && (
                      <motion.span
                        layoutId="wm-type-tab"
                        className="absolute inset-0 rounded-xl bg-white shadow-xs ring-1 ring-slate-200/80"
                      />
                    )}
                    <ImagePlus className="relative z-10 h-4 w-4 text-[#E5322D]" />
                    <span className="relative z-10">Chèn ảnh / Logo</span>
                  </button>
                </div>
              </div>

              <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
                {wmType === 'text' ? (
                  <>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-slate-700">
                        Nội dung Watermark
                      </label>
                      <input
                        type="text"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        placeholder="Nhập chữ bản quyền..."
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#E5322D]"
                      />
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-700">
                        <span>Kích thước chữ</span>
                        <span className="text-[#E5322D]">{fontSize} pt</span>
                      </div>
                      <input
                        type="range"
                        min={16}
                        max={72}
                        value={fontSize}
                        onChange={(e) => setFontSize(Number(e.target.value))}
                        className="w-full accent-[#E5322D]"
                      />
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-bold text-slate-700">
                        Màu chữ
                      </p>
                      <div className="flex items-center gap-2.5">
                        {WATERMARK_COLORS.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            title={c.label}
                            onClick={() => setTextColorHex(c.hex)}
                            className={cn(
                              'flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 transition-transform',
                              textColorHex === c.hex
                                ? 'scale-110 border-[#E5322D]'
                                : 'border-white ring-1 ring-slate-300'
                            )}
                            style={{ backgroundColor: c.hex }}
                          >
                            {textColorHex === c.hex && (
                              <Check className="h-3.5 w-3.5 text-white" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700">
                        Ảnh / Logo đóng dấu
                      </span>
                      <button
                        type="button"
                        onClick={() => setImageDataUrl(generateSampleLogoDataUrl())}
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-bold text-[#E5322D] hover:underline"
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>Dùng logo mẫu</span>
                      </button>
                    </div>

                    {imageDataUrl && (
                      <div className="flex h-24 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <img
                          src={imageDataUrl}
                          alt="Logo preview"
                          className="max-h-18 object-contain"
                        />
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="w-full cursor-pointer rounded-xl border border-dashed border-rose-300 bg-rose-50/40 py-2.5 text-xs font-bold text-[#E5322D] hover:bg-rose-50"
                    >
                      Tải ảnh Logo từ máy (.PNG / .JPG)
                    </button>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-700">
                        <span>Tỷ lệ kích thước Logo</span>
                        <span className="text-[#E5322D]">{imageScalePct}%</span>
                      </div>
                      <input
                        type="range"
                        min={15}
                        max={85}
                        value={imageScalePct}
                        onChange={(e) => setImageScalePct(Number(e.target.value))}
                        className="w-full accent-[#E5322D]"
                      />
                    </div>
                  </div>
                )}

                {/* Angle & Opacity */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-700">
                    <span>Góc xoay</span>
                    <span className="text-[#E5322D]">{angleDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={-90}
                    max={90}
                    value={angleDeg}
                    onChange={(e) => setAngleDeg(Number(e.target.value))}
                    className="w-full accent-[#E5322D]"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-700">
                    <span>Độ mờ (Opacity)</span>
                    <span className="text-[#E5322D]">{opacityPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={opacityPct}
                    onChange={(e) => setOpacityPct(Number(e.target.value))}
                    className="w-full accent-[#E5322D]"
                  />
                </div>

                {/* Position Layout */}
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Bố cục đóng dấu
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setLayout('center')}
                      className={cn(
                        'cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition-all',
                        layout === 'center'
                          ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      Giữa trang
                    </button>
                    <button
                      type="button"
                      onClick={() => setLayout('tile')}
                      className={cn(
                        'cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition-all',
                        layout === 'tile'
                          ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      Lặp lại phủ kín trang
                    </button>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200/80 bg-white p-4">
                <motion.button
                  type="button"
                  disabled={!isValid}
                  whileHover={isValid ? { y: -1, scale: 1.01 } : undefined}
                  whileTap={isValid ? { scale: 0.99 } : undefined}
                  onClick={handleApply}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-white shadow-[0_12px_28px_-8px_rgba(229,50,45,0.55)] hover:bg-[#d32823] disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  <span className="flex items-center gap-2 text-base font-bold">
                    <Stamp className="h-4.5 w-4.5" />
                    <span>Chèn Watermark</span>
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
            key="wm-processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProcessingView
              progress={progress}
              statusText={statusText}
              fileName={docMeta.fileName}
              title="PDF VIỆT PRO đang đóng dấu bản quyền..."
            />
          </motion.div>
        )}

        {stage === 'done' && result && (
          <motion.div
            key="wm-done"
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
                Chèn Watermark thành công!
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Đã đóng dấu toàn bộ {result.pageCount} trang • Dung lượng{' '}
                <strong>{formatBytes(result.size)}</strong>
              </p>

              <div className="mt-6 flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-left">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pink-50 text-pink-600">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {result.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {layout === 'tile' ? 'Lưới lặp lại phủ kín' : 'Giữa trang'} •{' '}
                    Độ mờ {opacityPct}%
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
                  <span>Đóng dấu tệp khác</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
