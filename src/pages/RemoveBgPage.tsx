import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { saveAs } from 'file-saver';
import {
  ArrowLeft,
  Check,
  Download,
  Palette,
  RefreshCw,
  Scissors,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useUploadValidator } from '../hooks/useUploadValidator';
import {
  canvasToBlob,
  composeRemovedBgCanvas,
  generateSampleSubjectPhotoFile,
  loadImageFromFile,
  loadImageFromUrl,
  removeBackgroundWithAi,
} from '../utils/imageProcessor';
import { formatBytes } from '../utils/pageParser';
import { cn } from '../utils/cn';
import { ImageStudioUpload } from '../components/ImageStudioUpload';
import { BeforeAfterSlider } from '../components/BeforeAfterSlider';
import { ProcessingView } from '../components/ProcessingView';

const BG_PRESETS: Array<{ id: string; label: string; value: string }> = [
  { id: 'transparent', label: 'Trong suốt (PNG)', value: 'transparent' },
  { id: 'white', label: 'Nền trắng (Ảnh thẻ)', value: '#FFFFFF' },
  { id: 'blue', label: 'Nền xanh dương (Hồ sơ)', value: '#1D4ED8' },
  { id: 'rose', label: 'Đỏ san hô nhẹ', value: '#FFF1F2' },
];

export function RemoveBgPage() {
  const { validateFiles, validateBeforeProcess, recordSuccess } =
    useUploadValidator('remove-bg');
  const filePickerRef = useRef<HTMLInputElement>(null);

  const [stage, setStage] = useState<'upload' | 'processing' | 'workspace'>(
    'upload'
  );
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [foregroundImg, setForegroundImg] = useState<HTMLImageElement | null>(
    null
  );
  const [afterUrl, setAfterUrl] = useState<string | null>(null);

  const [bgColor, setBgColor] = useState<'transparent' | string>('transparent');
  const [customHex, setCustomHex] = useState('#0EA5E9');
  const [feather, setFeather] = useState(1);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [exportSuccessMsg, setExportSuccessMsg] = useState<string | null>(null);

  const beforeUrlRef = useRef<string | null>(null);
  const fgUrlRef = useRef<string | null>(null);
  const afterUrlRef = useRef<string | null>(null);

  const cleanupAllUrls = useCallback(() => {
    if (beforeUrlRef.current) {
      URL.revokeObjectURL(beforeUrlRef.current);
      beforeUrlRef.current = null;
    }
    if (fgUrlRef.current) {
      URL.revokeObjectURL(fgUrlRef.current);
      fgUrlRef.current = null;
    }
    if (afterUrlRef.current) {
      URL.revokeObjectURL(afterUrlRef.current);
      afterUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => cleanupAllUrls();
  }, [cleanupAllUrls]);

  const handleFileSelected = useCallback(
    async (file: File) => {
      if (!validateFiles([file])) return;
      setErrorMessage(null);
      setExportSuccessMsg(null);

      try {
        const { objectUrl } = await loadImageFromFile(file);
        cleanupAllUrls();
        beforeUrlRef.current = objectUrl;
        setSourceFile(file);
        setBeforeUrl(objectUrl);

        setStage('processing');
        setProgress(5);
        setStatusText('Đang tải mô hình AI tách nền...');

        const cutoutBlob = await removeBackgroundWithAi(file, (pct, msg) => {
          setProgress(pct);
          setStatusText(msg);
        });

        const fgObjUrl = URL.createObjectURL(cutoutBlob);
        fgUrlRef.current = fgObjUrl;
        const fgImg = await loadImageFromUrl(fgObjUrl);

        setForegroundImg(fgImg);
        setBgColor('transparent');
        setFeather(1);
        setStage('workspace');
      } catch (err) {
        console.error('Remove BG error:', err);
        cleanupAllUrls();
        setStage('upload');
        setErrorMessage(
          err instanceof Error
            ? `Không thể tách nền ảnh: ${err.message}`
            : 'Đã xảy ra lỗi khi tách nền bằng AI. Vui lòng thử lại.'
        );
      }
    },
    [cleanupAllUrls, validateFiles]
  );

  const handleLoadSample = async () => {
    if (!validateBeforeProcess()) return;
    setErrorMessage(null);
    setIsGeneratingSample(true);
    try {
      const sample = await generateSampleSubjectPhotoFile();
      setIsGeneratingSample(false);
      await handleFileSelected(sample);
    } catch {
      setIsGeneratingSample(false);
      setErrorMessage('Không thể tạo ảnh sản phẩm mẫu.');
    }
  };

  // Real-time composite preview when user tweaks feather or background color
  useEffect(() => {
    if (!foregroundImg || stage !== 'workspace') return;
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      try {
        const canvas = composeRemovedBgCanvas(
          foregroundImg,
          { background: bgColor, feather },
          1100
        );
        const blob = await canvasToBlob(canvas, 'image/png');
        canvas.width = 0;
        canvas.height = 0;
        if (cancelled) return;

        const nextUrl = URL.createObjectURL(blob);
        if (afterUrlRef.current) URL.revokeObjectURL(afterUrlRef.current);
        afterUrlRef.current = nextUrl;
        setAfterUrl(nextUrl);
      } catch {
        // ignore transient preview error
      }
    }, 30);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [foregroundImg, stage, bgColor, feather]);

  const handleDownload = async (format: 'png' | 'jpg') => {
    if (!foregroundImg || !sourceFile) return;
    if (!validateBeforeProcess()) return;

    setIsExporting(true);
    setExportSuccessMsg(null);
    try {
      const effectiveBg =
        format === 'jpg' && bgColor === 'transparent' ? '#FFFFFF' : bgColor;
      const canvas = composeRemovedBgCanvas(foregroundImg, {
        background: effectiveBg,
        feather,
      });
      const mime = format === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await canvasToBlob(canvas, mime, 0.94);
      canvas.width = 0;
      canvas.height = 0;

      const base =
        sourceFile.name.replace(/\.(jpe?g|png|webp)$/i, '') || 'Anh_tach_nen';
      const outName = `${base}_xoa_nen.${format}`;
      saveAs(blob, outName);

      recordSuccess(sourceFile.name, sourceFile.size);
      setExportSuccessMsg(
        `Đã tải xuống ${outName} (${formatBytes(blob.size)}) thành công!`
      );
    } catch {
      setErrorMessage('Không thể xuất tệp ảnh đã tách nền.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleReset = () => {
    cleanupAllUrls();
    setSourceFile(null);
    setBeforeUrl(null);
    setForegroundImg(null);
    setAfterUrl(null);
    setExportSuccessMsg(null);
    setErrorMessage(null);
    setStage('upload');
  };

  return (
    <>
      <input
        ref={filePickerRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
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
            key="rmbg-upload"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ImageStudioUpload
              onFileSelected={handleFileSelected}
              onLoadSample={handleLoadSample}
              isLoading={false}
              isGeneratingSample={isGeneratingSample}
              errorMessage={errorMessage}
              eyebrow="AI Vision • Tách nền tự động trực tiếp trên trình duyệt"
              titlePrefix="Xóa nền ảnh thông minh"
              titleAccent="bằng AI"
              subtitle="Tự động nhận diện người, sản phẩm, con dấu và tách sạch phông nền thành PNG trong suốt chỉ với 1 chạm, không cần API key."
              sampleLabel="Dùng thử ảnh sản phẩm Studio mẫu"
            />
          </motion.div>
        )}

        {stage === 'processing' && (
          <motion.div
            key="rmbg-processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProcessingView
              progress={progress}
              statusText={statusText}
              fileName={sourceFile?.name ?? 'Anh_xu_ly.png'}
              title="AI đang tách nền ảnh của bạn..."
            />
          </motion.div>
        )}

        {stage === 'workspace' && beforeUrl && (
          <motion.div
            key="rmbg-workspace"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="bg-dot-pattern min-h-[calc(100vh-4rem)] px-4 py-6 sm:px-6 lg:px-8"
          >
            <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left: Before / After Checkerboard Preview */}
              <div className="space-y-4 lg:col-span-8">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-2xs">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleReset}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Quay lại</span>
                    </button>
                    <div className="min-w-0">
                      <p className="max-w-[260px] truncate text-sm font-extrabold text-slate-900">
                        {sourceFile?.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {foregroundImg?.naturalWidth} ×{' '}
                        {foregroundImg?.naturalHeight} px • Đã tách sạch nền
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => filePickerRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-rose-200 hover:text-[#E5322D]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Tách ảnh khác</span>
                  </button>
                </div>

                <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
                  <BeforeAfterSlider
                    beforeUrl={beforeUrl}
                    afterUrl={afterUrl ?? beforeUrl}
                    beforeLabel="Ảnh gốc"
                    afterLabel={
                      bgColor === 'transparent' ? 'Nền trong suốt' : 'Đã đổi nền'
                    }
                    showCheckerboard={bgColor === 'transparent'}
                    afterBackgroundColor={bgColor}
                  />
                </div>
              </div>

              {/* Right: Background & Edge Feathering Sidebar */}
              <aside className="lg:col-span-4">
                <div className="sticky top-24 space-y-5 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6">
                  <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-fuchsia-50 text-fuchsia-600">
                      <Scissors className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        Tùy chỉnh Sau khi Tách nền
                      </h2>
                      <p className="text-xs text-slate-500">
                        Đổi nền nhanh &amp; làm mượt viền chủ thể
                      </p>
                    </div>
                  </div>

                  {/* Background Picker */}
                  <div>
                    <p className="mb-2.5 text-xs font-extrabold uppercase tracking-wider text-slate-400">
                      Thay màu nền nhanh
                    </p>
                    <div className="grid grid-cols-1 gap-2">
                      {BG_PRESETS.map((preset) => {
                        const active = bgColor === preset.value;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => setBgColor(preset.value)}
                            className={cn(
                              'flex cursor-pointer items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left transition-all',
                              active
                                ? 'border-[#E5322D] bg-rose-50/70'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            )}
                          >
                            <div className="flex items-center gap-2.5">
                              <span
                                className={cn(
                                  'h-6 w-6 shrink-0 rounded-lg border border-slate-300',
                                  preset.value === 'transparent' &&
                                    'bg-checkerboard'
                                )}
                                style={
                                  preset.value !== 'transparent'
                                    ? { backgroundColor: preset.value }
                                    : undefined
                                }
                              />
                              <span className="text-xs font-bold text-slate-800">
                                {preset.label}
                              </span>
                            </div>
                            {active && (
                              <Check className="h-4 w-4 text-[#E5322D]" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Custom Hex Color */}
                    <div className="mt-3 flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                        <Palette className="h-4 w-4 text-[#E5322D]" />
                        <span>Chọn màu tùy ý</span>
                      </div>
                      <input
                        type="color"
                        aria-label="Chọn màu nền tùy ý"
                        value={customHex}
                        onChange={(e) => {
                          setCustomHex(e.target.value);
                          setBgColor(e.target.value);
                        }}
                        className="h-8 w-12 cursor-pointer rounded-lg border border-slate-300 bg-white p-0.5"
                      />
                    </div>
                  </div>

                  {/* Feather Slider */}
                  <div className="border-t border-slate-100 pt-4">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-slate-700">
                        Làm mượt viền (Feather)
                      </span>
                      <span className="text-[#E5322D]">{feather} px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={8}
                      step={1}
                      value={feather}
                      onChange={(e) => setFeather(Number(e.target.value))}
                      className="mt-1.5 w-full accent-[#E5322D]"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Giảm viền răng cưa quanh tóc, áo và cạnh sản phẩm.
                    </p>
                  </div>

                  {exportSuccessMsg && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800">
                      {exportSuccessMsg}
                    </div>
                  )}

                  <div className="space-y-2.5 pt-1">
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => handleDownload('png')}
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#E5322D] py-3.5 text-sm font-bold text-white shadow-lg shadow-rose-500/25 transition-all hover:bg-[#d32823] disabled:opacity-60"
                    >
                      {isExporting ? (
                        <RefreshCw className="h-4.5 w-4.5 animate-spin" />
                      ) : (
                        <Download className="h-4.5 w-4.5" />
                      )}
                      <span>
                        {bgColor === 'transparent'
                          ? 'Tải xuống PNG trong suốt'
                          : 'Tải xuống PNG đã ghép nền'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => handleDownload('jpg')}
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[#E5322D]" />
                      <span>Tải xuống JPG (Nền đặc, dung lượng nhẹ)</span>
                    </button>
                  </div>
                </div>
              </aside>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
