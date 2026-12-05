import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { saveAs } from 'file-saver';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  FileUp,
  Loader2,
  Presentation,
  RefreshCw,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { AppStage } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import {
  exportSlidesToPdfBlob,
  generateSamplePptxBytes,
  parsePptxFile,
  type ParsedSlide,
} from '../utils/pptxToPdf';
import { cn } from '../utils/cn';
import { useUploadValidator } from '../hooks/useUploadValidator';
import { ProcessingView } from '../components/ProcessingView';

export function PowerPointToPdfPage() {
  const { validateFiles, validateBeforeProcess, recordSuccess } =
    useUploadValidator('pptx-to-pdf');
  const inputRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<AppStage>('upload');

  const [docInfo, setDocInfo] = useState<{
    fileName: string;
    baseName: string;
    fileSize: number;
    slides: ParsedSlide[];
  } | null>(null);

  const [aspect, setAspect] = useState<'16x9' | 'a4'>('16x9');
  const [showSlideNumbers, setShowSlideNumbers] = useState(true);

  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [pdfResult, setPdfResult] = useState<{
    name: string;
    blob: Blob;
  } | null>(null);

  const loadBuffer = useCallback(
    async (buffer: ArrayBuffer, fileName: string, fileSize: number) => {
      setErrorMessage(null);
      setIsLoading(true);
      try {
        const slides = await parsePptxFile(buffer);
        const baseName = fileName.replace(/\.pptx$/i, '') || 'Trinh_chieu';
        setDocInfo({ fileName, baseName, fileSize, slides });
        setPdfResult(null);
        setStage('workspace');
      } catch (err) {
        console.error('PPTX parse error:', err);
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Không thể đọc tệp .PPTX này. Vui lòng kiểm tra lại.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.ppt') && !lower.endsWith('.pptx')) {
        setErrorMessage(
          'Định dạng .PPT cũ chưa hỗ trợ trực tiếp trên trình duyệt. Vui lòng lưu lại dưới dạng .PPTX.'
        );
        return;
      }
      if (!lower.endsWith('.pptx')) {
        setErrorMessage('Vui lòng chọn tệp PowerPoint có định dạng .PPTX.');
        return;
      }
      if (!validateFiles([file])) return;
      const buffer = await file.arrayBuffer();
      await loadBuffer(buffer, file.name, file.size);
    },
    [loadBuffer, validateFiles]
  );

  useEffect(() => {
    if (stage !== 'upload') return;
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      e.preventDefault();
      depth += 1;
      setIsDragging(true);
    };
    const onOver = (e: DragEvent) => e.preventDefault();
    const onLeave = (e: DragEvent) => {
      e.preventDefault();
      depth = Math.max(0, depth - 1);
      if (depth === 0) setIsDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setIsDragging(false);
      const f = e.dataTransfer?.files?.[0];
      if (f) handleFileSelected(f);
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
  }, [stage, handleFileSelected]);

  const handleLoadSample = async () => {
    setErrorMessage(null);
    setIsGeneratingSample(true);
    try {
      const sample = await generateSamplePptxBytes();
      const ab = sample.bytes.buffer.slice(
        sample.bytes.byteOffset,
        sample.bytes.byteOffset + sample.bytes.byteLength
      ) as ArrayBuffer;
      await loadBuffer(ab, sample.fileName, sample.bytes.byteLength);
    } catch (err) {
      console.error('Sample PPTX error:', err);
      setErrorMessage('Không thể tạo tệp PowerPoint mẫu.');
    } finally {
      setIsGeneratingSample(false);
    }
  };

  const handleConvert = async () => {
    if (!docInfo) return;
    if (!validateBeforeProcess()) return;
    setStage('processing');
    setProgress(8);
    setStatusText('Đang chuẩn bị chuyển đổi PowerPoint sang PDF...');
    try {
      const blob = await exportSlidesToPdfBlob(
        docInfo.slides,
        { aspect, showSlideNumbers },
        (pct, text) => {
          setProgress(pct);
          setStatusText(text);
        }
      );
      setPdfResult({ name: `${docInfo.baseName}.pdf`, blob });
      recordSuccess(docInfo.fileName, docInfo.fileSize);
      setStage('done');
    } catch (err) {
      console.error('PPTX to PDF error:', err);
      setErrorMessage('Đã xảy ra lỗi khi xuất PDF từ PowerPoint.');
      setStage('workspace');
    }
  };

  const handleReset = () => {
    setDocInfo(null);
    setPdfResult(null);
    setErrorMessage(null);
    setStage('upload');
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileSelected(f);
          e.target.value = '';
        }}
      />

      <AnimatePresence mode="wait">
        {stage === 'upload' && (
          <motion.section
            key="ppt-upload"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="bg-dot-pattern flex min-h-[calc(100vh-4rem)] flex-col items-center justify-center px-4 py-12"
          >
            <div className="mx-auto flex w-full max-w-3xl flex-col items-center text-center">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-orange-200/80 bg-white/90 px-3.5 py-1 text-xs font-semibold text-orange-600 shadow-xs">
                <Presentation className="h-3.5 w-3.5" />
                <span>Chuyển đổi .PPTX • Xem trước từng Slide trực quan</span>
              </div>

              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
                Chuyển PowerPoint sang{' '}
                <span className="bg-gradient-to-r from-orange-600 to-[#E5322D] bg-clip-text text-transparent">
                  file PDF
                </span>
              </h1>

              <p className="mt-4 max-w-2xl text-base text-slate-600 sm:text-lg">
                Trích xuất nội dung văn bản và hình ảnh từ tệp thuyết trình .PPTX,
                hiển thị xem trước từng slide sắc nét và xuất PDF trong vài giây.
              </p>

              <motion.div
                animate={{ scale: isDragging ? 1.02 : 1 }}
                className={cn(
                  'mt-9 w-full rounded-3xl border-2 border-dashed bg-white/95 p-8 shadow-lg sm:p-11',
                  isDragging
                    ? 'border-[#E5322D] bg-rose-50/70'
                    : 'border-slate-300'
                )}
              >
                <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-50 text-orange-600">
                  {isLoading || isGeneratingSample ? (
                    <Loader2 className="h-7 w-7 animate-spin" />
                  ) : (
                    <FileUp className="h-7 w-7" />
                  )}
                </div>

                <motion.button
                  type="button"
                  disabled={isLoading || isGeneratingSample}
                  whileHover={{ y: -2, scale: 1.015 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(229,50,45,0.55)] hover:bg-[#d32823] disabled:opacity-60"
                >
                  <FileUp className="h-5 w-5" />
                  <span>Chọn tệp PowerPoint (.pptx)</span>
                </motion.button>

                <p className="mt-3 text-sm text-slate-500">
                  Hoặc kéo thả tệp .PPTX từ máy tính của bạn vào đây
                </p>

                <button
                  type="button"
                  disabled={isLoading || isGeneratingSample}
                  onClick={handleLoadSample}
                  className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 hover:border-orange-200 hover:bg-orange-50 hover:text-orange-700"
                >
                  <Sparkles className="h-4 w-4 text-orange-600" />
                  <span>Dùng thử với file PowerPoint mẫu (4 slide)</span>
                </button>

                {errorMessage && (
                  <div className="mx-auto mt-5 flex max-w-lg items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-left text-sm text-rose-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5322D]" />
                    <span>{errorMessage}</span>
                  </div>
                )}
              </motion.div>
            </div>
          </motion.section>
        )}

        {stage === 'workspace' && docInfo && (
          <motion.div
            key="ppt-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            {/* Left 70%: Slide Preview Deck */}
            <div className="flex w-full flex-col bg-slate-100/80 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                    <Presentation className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {docInfo.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      <strong>{docInfo.slides.length} slide</strong> •{' '}
                      {formatBytes(docInfo.fileSize)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-rose-200 hover:text-[#E5322D]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Đổi file PowerPoint khác</span>
                </button>
              </div>

              <div className="flex-1 space-y-5 p-4 sm:p-6">
                <div className="mx-auto max-w-4xl space-y-5">
                  {docInfo.slides.map((slide) => (
                    <div
                      key={`slide-${slide.slideNumber}`}
                      className={cn(
                        'relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-all',
                        aspect === '16x9' ? 'aspect-[16/9]' : 'min-h-[340px]'
                      )}
                    >
                      <div className="h-2 w-full bg-orange-500" />
                      <div className="flex h-[calc(100%-8px)] flex-col justify-between p-6 sm:p-8">
                        <div>
                          <div className="mb-3 flex items-center justify-between">
                            <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-[11px] font-bold text-orange-700">
                              Slide {slide.slideNumber}
                            </span>
                          </div>
                          <h2 className="text-lg font-extrabold text-slate-900 sm:text-2xl">
                            {slide.title}
                          </h2>
                          <ul className="mt-4 space-y-2 text-sm text-slate-700">
                            {slide.paragraphs.map((p, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
                                <span>{p}</span>
                              </li>
                            ))}
                          </ul>
                          {slide.images.length > 0 && (
                            <div className="mt-4 flex flex-wrap gap-3">
                              {slide.images.slice(0, 3).map((imgSrc, iIdx) => (
                                <img
                                  key={iIdx}
                                  src={imgSrc}
                                  alt={`Hình minh họa slide ${slide.slideNumber}`}
                                  className="max-h-32 rounded-lg border border-slate-200 object-contain"
                                />
                              ))}
                            </div>
                          )}
                        </div>
                        {showSlideNumbers && (
                          <div className="mt-4 border-t border-slate-100 pt-2 text-right text-[11px] font-medium text-slate-400">
                            Slide {slide.slideNumber} / {docInfo.slides.length}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right 30% Settings Sidebar */}
            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-5">
                <h2 className="text-base font-extrabold text-slate-900">
                  Cấu hình xuất PDF
                </h2>
                <p className="text-xs text-slate-500">
                  Mỗi slide tương ứng với 1 trang PDF độc lập
                </p>
              </div>

              <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Tỷ lệ trang PDF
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
                      Slide 16:9 Ngang
                    </button>
                    <button
                      type="button"
                      onClick={() => setAspect('a4')}
                      className={cn(
                        'cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition-all',
                        aspect === 'a4'
                          ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      Khổ A4 Dọc
                    </button>
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                  <input
                    type="checkbox"
                    checked={showSlideNumbers}
                    onChange={(e) => setShowSlideNumbers(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#E5322D]"
                  />
                  <span className="text-xs leading-relaxed font-medium text-slate-700">
                    Hiển thị đánh số thứ tự slide ở cuối mỗi trang PDF
                  </span>
                </label>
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
                    <span>Chuyển sang PDF</span>
                    <ArrowRight className="h-4 w-4" />
                  </span>
                  <span className="rounded-xl bg-white/20 px-2.5 py-1 text-xs font-bold">
                    {docInfo.slides.length} trang
                  </span>
                </motion.button>
              </div>
            </aside>
          </motion.div>
        )}

        {stage === 'processing' && docInfo && (
          <motion.div
            key="ppt-processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProcessingView
              progress={progress}
              statusText={statusText}
              fileName={docInfo.fileName}
            />
          </motion.div>
        )}

        {stage === 'done' && pdfResult && (
          <motion.div
            key="ppt-done"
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
                Chuyển PowerPoint sang PDF thành công!
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Dung lượng tệp PDF: <strong>{formatBytes(pdfResult.blob.size)}</strong>
              </p>

              <div className="mt-6 flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-left">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {pdfResult.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {docInfo?.slides.length} slide • {aspect === '16x9' ? '16:9 Ngang' : 'A4 Dọc'}
                  </p>
                </div>
              </div>

              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => saveAs(pdfResult.blob, pdfResult.name)}
                className="mt-6 inline-flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(229,50,45,0.5)] hover:bg-[#d32823]"
              >
                <Download className="h-5 w-5" />
                <span>Tải xuống {pdfResult.name}</span>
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
                  <span>Chuyển tệp khác</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
