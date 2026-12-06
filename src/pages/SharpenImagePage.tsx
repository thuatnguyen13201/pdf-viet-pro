import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { saveAs } from 'file-saver';
import {
  ArrowLeft,
  Check,
  Download,
  Image as ImageIcon,
  RefreshCw,
  Sliders,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useUploadValidator } from '../hooks/useUploadValidator';
import {
  canvasToBlob,
  generateSampleBlurPhotoFile,
  loadImageFromFile,
  processSharpenImage,
  type SharpenOptions,
} from '../utils/imageProcessor';
import { formatBytes } from '../utils/pageParser';
import { cn } from '../utils/cn';
import { ImageStudioUpload } from '../components/ImageStudioUpload';
import { BeforeAfterSlider } from '../components/BeforeAfterSlider';

type SharpenPresetId = 'light' | 'standard' | 'ultra' | 'custom';
type ExportImageFormat = 'png' | 'jpg';

const SHARPEN_PRESETS: Array<{
  id: Exclude<SharpenPresetId, 'custom'>;
  label: string;
  desc: string;
  options: Omit<SharpenOptions, 'upscale2x'>;
}> = [
  {
    id: 'light',
    label: 'Nhẹ (Tự nhiên)',
    desc: 'Giữ da mặt & ảnh chụp tự nhiên',
    options: { sharpness: 30, contrast: 6, denoise: 12 },
  },
  {
    id: 'standard',
    label: 'Tiêu chuẩn (Khuyên dùng)',
    desc: 'Cân bằng sắc nét cho mọi ảnh',
    options: { sharpness: 58, contrast: 14, denoise: 18 },
  },
  {
    id: 'ultra',
    label: 'Cực nét (Tài liệu / Chữ)',
    desc: 'Làm rõ chữ nhỏ & ảnh mờ mạnh',
    options: { sharpness: 92, contrast: 28, denoise: 25 },
  },
];

export function SharpenImagePage() {
  const { validateFiles, validateBeforeProcess, recordSuccess } =
    useUploadValidator('sharpen-image');
  const filePickerRef = useRef<HTMLInputElement>(null);

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);

  const [preset, setPreset] = useState<SharpenPresetId>('standard');
  const [sharpness, setSharpness] = useState(58);
  const [contrast, setContrast] = useState(14);
  const [denoise, setDenoise] = useState(18);
  const [upscale2x, setUpscale2x] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportImageFormat>('png');

  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [exportSuccessMsg, setExportSuccessMsg] = useState<string | null>(null);

  const sourceUrlRef = useRef<string | null>(null);
  const afterUrlRef = useRef<string | null>(null);

  const revokeUrls = useCallback(() => {
    if (sourceUrlRef.current) {
      URL.revokeObjectURL(sourceUrlRef.current);
      sourceUrlRef.current = null;
    }
    if (afterUrlRef.current) {
      URL.revokeObjectURL(afterUrlRef.current);
      afterUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => revokeUrls();
  }, [revokeUrls]);

  const handleFileSelected = useCallback(
    async (file: File) => {
      if (!validateFiles([file])) return;
      setErrorMessage(null);
      setExportSuccessMsg(null);
      setIsLoading(true);
      try {
        const { img, objectUrl } = await loadImageFromFile(file);
        revokeUrls();
        sourceUrlRef.current = objectUrl;
        setSourceFile(file);
        setSourceImg(img);
        setSourceUrl(objectUrl);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Không thể mở tệp ảnh. Vui lòng thử ảnh khác.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [revokeUrls, validateFiles]
  );

  const handleLoadSample = async () => {
    if (!validateBeforeProcess()) return;
    setErrorMessage(null);
    setIsGeneratingSample(true);
    try {
      const sampleFile = await generateSampleBlurPhotoFile();
      await handleFileSelected(sampleFile);
    } catch {
      setErrorMessage('Không thể tạo ảnh mẫu. Vui lòng thử lại.');
    } finally {
      setIsGeneratingSample(false);
    }
  };

  // Real-time preview processing
  useEffect(() => {
    if (!sourceImg) return;
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      try {
        const canvas = processSharpenImage(
          sourceImg,
          { sharpness, contrast, denoise, upscale2x: false },
          1200
        );
        const blob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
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
    }, 35);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sourceImg, sharpness, contrast, denoise]);

  const applyPreset = (p: (typeof SHARPEN_PRESETS)[number]) => {
    setPreset(p.id);
    setSharpness(p.options.sharpness);
    setContrast(p.options.contrast);
    setDenoise(p.options.denoise);
  };

  const handleDownload = async () => {
    if (!sourceImg || !sourceFile) return;
    if (!validateBeforeProcess()) return;

    setIsExporting(true);
    setExportSuccessMsg(null);
    try {
      // Allow UI spinner frame to paint before full-res convolution
      await new Promise((r) => setTimeout(r, 40));
      const canvas = processSharpenImage(sourceImg, {
        sharpness,
        contrast,
        denoise,
        upscale2x,
      });
      const mime = exportFormat === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await canvasToBlob(canvas, mime, 0.94);
      canvas.width = 0;
      canvas.height = 0;

      const base =
        sourceFile.name.replace(/\.(jpe?g|png|webp)$/i, '') || 'Anh_sac_net';
      const outName = `${base}_lam_net${upscale2x ? '_2x' : ''}.${exportFormat}`;
      saveAs(blob, outName);

      recordSuccess(sourceFile.name, sourceFile.size);
      setExportSuccessMsg(
        `Đã xuất ảnh ${outName} (${formatBytes(blob.size)}) thành công!`
      );
    } catch {
      setErrorMessage('Đã xảy ra lỗi khi xuất ảnh làm nét. Vui lòng thử lại.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleReset = () => {
    revokeUrls();
    setSourceFile(null);
    setSourceImg(null);
    setSourceUrl(null);
    setAfterUrl(null);
    setExportSuccessMsg(null);
    setErrorMessage(null);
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
        {!sourceImg || !sourceUrl ? (
          <motion.div
            key="sharpen-upload"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ImageStudioUpload
              onFileSelected={handleFileSelected}
              onLoadSample={handleLoadSample}
              isLoading={isLoading}
              isGeneratingSample={isGeneratingSample}
              errorMessage={errorMessage}
              eyebrow="Image Studio • Khử mờ & Unsharp Mask 3x3 thời gian thực"
              titlePrefix="Làm nét & Khôi phục ảnh"
              titleAccent="siêu sắc nét"
              subtitle="Nâng cao độ rõ chi tiết cho ảnh chụp tài liệu, ảnh sản phẩm hoặc ảnh bị mờ nhẹ chỉ trong vài giây ngay trên trình duyệt."
              sampleLabel="Dùng thử ảnh tài liệu chụp mờ mẫu"
            />
          </motion.div>
        ) : (
          <motion.div
            key="sharpen-workspace"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="bg-dot-pattern min-h-[calc(100vh-4rem)] px-4 py-6 sm:px-6 lg:px-8"
          >
            <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left: Interactive Before/After Preview */}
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
                        Kích thước gốc: {sourceImg.naturalWidth} ×{' '}
                        {sourceImg.naturalHeight} px
                        {upscale2x &&
                          ` → Xuất ${Math.min(
                            4096,
                            sourceImg.naturalWidth * 2
                          )} × ${Math.min(
                            4096,
                            sourceImg.naturalHeight * 2
                          )} px`}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => filePickerRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-rose-200 hover:text-[#E5322D]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Chọn ảnh khác</span>
                  </button>
                </div>

                <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
                  <BeforeAfterSlider
                    beforeUrl={sourceUrl}
                    afterUrl={afterUrl ?? sourceUrl}
                    beforeLabel="Ảnh gốc"
                    afterLabel="Đã làm nét"
                  />
                </div>
              </div>

              {/* Right: Settings Sidebar */}
              <aside className="lg:col-span-4">
                <div className="sticky top-24 space-y-5 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6">
                  <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                      <Sliders className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        Tùy chỉnh Làm nét ảnh
                      </h2>
                      <p className="text-xs text-slate-500">
                        Cập nhật trực tiếp theo thời gian thực
                      </p>
                    </div>
                  </div>

                  {/* Quick 3 Presets */}
                  <div>
                    <p className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-400">
                      Mức độ nhanh
                    </p>
                    <div className="space-y-2">
                      {SHARPEN_PRESETS.map((p) => {
                        const active = preset === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => applyPreset(p)}
                            className={cn(
                              'flex w-full cursor-pointer items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left transition-all',
                              active
                                ? 'border-[#E5322D] bg-rose-50/70'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            )}
                          >
                            <div>
                              <p
                                className={cn(
                                  'text-xs font-extrabold',
                                  active ? 'text-[#E5322D]' : 'text-slate-900'
                                )}
                              >
                                {p.label}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {p.desc}
                              </p>
                            </div>
                            {active && (
                              <Check className="h-4 w-4 shrink-0 text-[#E5322D]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Sliders */}
                  <div className="space-y-4 border-t border-slate-100 pt-4">
                    <div>
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-slate-700">Độ sắc nét</span>
                        <span className="text-[#E5322D]">{sharpness}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={sharpness}
                        onChange={(e) => {
                          setPreset('custom');
                          setSharpness(Number(e.target.value));
                        }}
                        className="mt-1.5 w-full accent-[#E5322D]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-slate-700">Tăng tương phản</span>
                        <span className="text-[#E5322D]">
                          {contrast > 0 ? `+${contrast}%` : `${contrast}%`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-20}
                        max={50}
                        value={contrast}
                        onChange={(e) => {
                          setPreset('custom');
                          setContrast(Number(e.target.value));
                        }}
                        className="mt-1.5 w-full accent-[#E5322D]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-slate-700">Khử nhiễu (Denoise)</span>
                        <span className="text-[#E5322D]">{denoise}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={denoise}
                        onChange={(e) => {
                          setPreset('custom');
                          setDenoise(Number(e.target.value));
                        }}
                        className="mt-1.5 w-full accent-[#E5322D]"
                      />
                    </div>

                    {/* Upscale 2x Switch */}
                    <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                      <div>
                        <p className="text-xs font-extrabold text-slate-800">
                          Phóng to độ phân giải (Upscale 2x)
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Nhân đôi chiều rộng &amp; cao khi xuất tệp
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={upscale2x}
                        onChange={(e) => setUpscale2x(e.target.checked)}
                        className="h-4.5 w-4.5 rounded accent-[#E5322D]"
                      />
                    </label>
                  </div>

                  {/* Export Format */}
                  <div className="border-t border-slate-100 pt-4">
                    <p className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-400">
                      Định dạng xuất
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setExportFormat('png')}
                        className={cn(
                          'flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold',
                          exportFormat === 'png'
                            ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        )}
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        <span>PNG (Chất lượng gốc)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportFormat('jpg')}
                        className={cn(
                          'flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold',
                          exportFormat === 'jpg'
                            ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        )}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>JPG (Nhẹ)</span>
                      </button>
                    </div>
                  </div>

                  {exportSuccessMsg && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800">
                      {exportSuccessMsg}
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={handleDownload}
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#E5322D] py-3.5 text-sm font-bold text-white shadow-lg shadow-rose-500/25 transition-all hover:bg-[#d32823] disabled:opacity-60"
                    >
                      {isExporting ? (
                        <>
                          <RefreshCw className="h-4.5 w-4.5 animate-spin" />
                          <span>Đang xử lý &amp; xuất ảnh...</span>
                        </>
                      ) : (
                        <>
                          <Download className="h-4.5 w-4.5" />
                          <span>
                            Tải xuống {exportFormat.toUpperCase()} sắc nét
                          </span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => applyPreset(SHARPEN_PRESETS[1])}
                      className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Đặt lại thông số chuẩn</span>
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
