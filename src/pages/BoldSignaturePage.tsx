import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { saveAs } from 'file-saver';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Check,
  Crop,
  Download,
  Feather,
  PenTool,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useUploadValidator } from '../hooks/useUploadValidator';
import {
  canvasToBlob,
  generateSamplePaperSignatureFile,
  loadImageFromFile,
  processBoldSignature,
} from '../utils/imageProcessor';
import {
  saveSignatureToVault,
  setPendingSignatureForPdf,
} from '../utils/signatureVault';
import { formatBytes } from '../utils/pageParser';
import { cn } from '../utils/cn';
import { ImageStudioUpload } from '../components/ImageStudioUpload';
import { BeforeAfterSlider } from '../components/BeforeAfterSlider';

const INK_SWATCHES: Array<{ id: string; label: string; color: string }> = [
  { id: 'original', label: 'Giữ màu gốc', color: 'original' },
  { id: 'blue', label: 'Xanh bút bi', color: '#0F4C81' },
  { id: 'black', label: 'Đen tuyền', color: '#000000' },
  { id: 'red', label: 'Đỏ con dấu', color: '#D32F2F' },
];

export function BoldSignaturePage() {
  const navigate = useNavigate();
  const { currentUser, openAuthModal } = useAuth();
  const { validateFiles, validateBeforeProcess, recordSuccess } =
    useUploadValidator('bold-signature');
  const filePickerRef = useRef<HTMLInputElement>(null);

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);

  const [threshold, setThreshold] = useState(46);
  const [boldness, setBoldness] = useState(55);
  const [inkColor, setInkColor] = useState<string>('#0F4C81');
  const [autoCrop, setAutoCrop] = useState(true);
  const [outputDims, setOutputDims] = useState<{ w: number; h: number } | null>(
    null
  );

  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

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
      setFeedbackMsg(null);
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
            : 'Không thể đọc tệp ảnh chữ ký. Vui lòng thử lại.'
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
      const sample = await generateSamplePaperSignatureFile();
      await handleFileSelected(sample);
    } catch {
      setErrorMessage('Không thể tạo ảnh chữ ký mẫu.');
    } finally {
      setIsGeneratingSample(false);
    }
  };

  // Real-time preview processing (shows full frame when sliding Before/After if !autoCrop, or clean transparent signature)
  useEffect(() => {
    if (!sourceImg) return;
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      try {
        const res = processBoldSignature(
          sourceImg,
          { threshold, boldness, inkColor, autoCrop },
          1400
        );
        const blob = await canvasToBlob(res.canvas, 'image/png');
        res.canvas.width = 0;
        res.canvas.height = 0;
        if (cancelled) return;

        setOutputDims({ w: res.croppedWidth, h: res.croppedHeight });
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
  }, [sourceImg, threshold, boldness, inkColor, autoCrop]);

  const renderFinalSignature = (): {
    dataUrl: string;
    aspectRatio: number;
    canvas: HTMLCanvasElement;
  } | null => {
    if (!sourceImg) return null;
    const res = processBoldSignature(
      sourceImg,
      { threshold, boldness, inkColor, autoCrop: true },
      1800
    );
    const dataUrl = res.canvas.toDataURL('image/png');
    const aspectRatio =
      res.croppedWidth / Math.max(1, res.croppedHeight);
    return { dataUrl, aspectRatio, canvas: res.canvas };
  };

  const handleDownloadPng = async () => {
    if (!sourceImg || !sourceFile) return;
    if (!validateBeforeProcess()) return;

    try {
      const res = processBoldSignature(
        sourceImg,
        { threshold, boldness, inkColor, autoCrop },
        2200
      );
      const blob = await canvasToBlob(res.canvas, 'image/png');
      res.canvas.width = 0;
      res.canvas.height = 0;

      const base =
        sourceFile.name.replace(/\.(jpe?g|png|webp)$/i, '') || 'Chu_ky';
      const outName = `${base}_trong_suot.png`;
      saveAs(blob, outName);

      recordSuccess(sourceFile.name, sourceFile.size);
      setFeedbackMsg(
        `Đã tải xuống ${outName} (${formatBytes(blob.size)}) thành công!`
      );
    } catch {
      setErrorMessage('Đã xảy ra lỗi khi xuất chữ ký PNG.');
    }
  };

  const handleSaveToVault = () => {
    if (!currentUser) {
      openAuthModal(
        'login',
        'Vui lòng đăng nhập để lưu chữ ký vào kho cá nhân của bạn.'
      );
      return;
    }
    const built = renderFinalSignature();
    if (!built || !sourceFile) return;
    const { dataUrl, aspectRatio, canvas } = built;
    canvas.width = 0;
    canvas.height = 0;

    saveSignatureToVault(currentUser.id, {
      id: `sig-studio-${Date.now()}`,
      label: sourceFile.name.replace(/\.(jpe?g|png|webp)$/i, ''),
      dataUrl,
      aspectRatio,
    });
    setFeedbackMsg(
      'Đã lưu vào Kho chữ ký cá nhân! Chữ ký này sẽ tự hiện sẵn khi bạn mở trang Ký tên PDF.'
    );
  };

  const handleUseForSignPdf = () => {
    if (!validateBeforeProcess()) return;
    const built = renderFinalSignature();
    if (!built || !sourceFile) return;
    const { dataUrl, aspectRatio, canvas } = built;
    canvas.width = 0;
    canvas.height = 0;

    const sig = {
      id: `sig-studio-${Date.now()}`,
      label: sourceFile.name.replace(/\.(jpe?g|png|webp)$/i, ''),
      dataUrl,
      aspectRatio,
    };

    if (currentUser) {
      saveSignatureToVault(currentUser.id, sig);
    }
    setPendingSignatureForPdf(sig);
    recordSuccess(sourceFile.name, sourceFile.size);
    navigate('/ky-ten-pdf');
  };

  const handleReset = () => {
    revokeUrls();
    setSourceFile(null);
    setSourceImg(null);
    setSourceUrl(null);
    setAfterUrl(null);
    setOutputDims(null);
    setFeedbackMsg(null);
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
            key="sig-upload"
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
              eyebrow="Tiện ích Văn phòng • Tách nền giấy nháp & làm đậm nét mực"
              titlePrefix="Làm đậm & Tách nền"
              titleAccent="chữ ký tay"
              subtitle="Biến ảnh chụp chữ ký trên giấy bị tối hoặc nét mảnh thành chữ ký điện tử sắc nét, nền trong suốt 100% để ký ngay vào hợp đồng PDF."
              sampleLabel="Dùng thử ảnh chữ ký giấy nháp mẫu"
            />
          </motion.div>
        ) : (
          <motion.div
            key="sig-workspace"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="bg-dot-pattern min-h-[calc(100vh-4rem)] px-4 py-6 sm:px-6 lg:px-8"
          >
            <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left: Before / After Checkerboard */}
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
                        {outputDims
                          ? `Đầu ra trong suốt: ${outputDims.w} × ${outputDims.h} px`
                          : 'Đang xử lý chữ ký...'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => filePickerRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-rose-200 hover:text-[#E5322D]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Chọn chữ ký khác</span>
                  </button>
                </div>

                <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
                  <BeforeAfterSlider
                    beforeUrl={sourceUrl}
                    afterUrl={afterUrl ?? sourceUrl}
                    beforeLabel="Ảnh giấy gốc"
                    afterLabel="Chữ ký trong suốt"
                    showCheckerboard
                  />
                </div>
              </div>

              {/* Right: Signature Tuning & PDF Integration */}
              <aside className="lg:col-span-4">
                <div className="sticky top-24 space-y-5 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6">
                  <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-[#E5322D]">
                      <Feather className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        Tinh chỉnh Chữ ký
                      </h2>
                      <p className="text-xs text-slate-500">
                        Lọc sạch nền giấy &amp; làm đậm nét bút
                      </p>
                    </div>
                  </div>

                  {/* Sliders */}
                  <div className="space-y-4">
                    <div>
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-slate-700">
                          Ngưỡng lọc nền giấy
                        </span>
                        <span className="text-[#E5322D]">{threshold}%</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={90}
                        value={threshold}
                        onChange={(e) => setThreshold(Number(e.target.value))}
                        className="mt-1.5 w-full accent-[#E5322D]"
                      />
                      <p className="mt-1 text-[11px] text-slate-500">
                        Tăng lên nếu nền giấy vẫn còn ám xám hoặc bóng mờ.
                      </p>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-slate-700">
                          Độ đậm nét mực (Ink Boldness)
                        </span>
                        <span className="text-[#E5322D]">{boldness}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={boldness}
                        onChange={(e) => setBoldness(Number(e.target.value))}
                        className="mt-1.5 w-full accent-[#E5322D]"
                      />
                    </div>
                  </div>

                  {/* Ink Color */}
                  <div className="border-t border-slate-100 pt-4">
                    <p className="mb-2.5 text-xs font-extrabold uppercase tracking-wider text-slate-400">
                      Đổi màu mực chữ ký
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {INK_SWATCHES.map((swatch) => {
                        const active = inkColor === swatch.color;
                        return (
                          <button
                            key={swatch.id}
                            type="button"
                            onClick={() => setInkColor(swatch.color)}
                            className={cn(
                              'flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition-all',
                              active
                                ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            )}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={cn(
                                  'h-4 w-4 shrink-0 rounded-full border border-slate-300',
                                  swatch.color === 'original' &&
                                    'bg-gradient-to-br from-slate-700 via-blue-700 to-slate-400'
                                )}
                                style={
                                  swatch.color !== 'original'
                                    ? { backgroundColor: swatch.color }
                                    : undefined
                                }
                              />
                              <span>{swatch.label}</span>
                            </div>
                            {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Auto-Crop Toggle */}
                  <button
                    type="button"
                    onClick={() => setAutoCrop((c) => !c)}
                    className={cn(
                      'flex w-full cursor-pointer items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left transition-colors',
                      autoCrop
                        ? 'border-emerald-200 bg-emerald-50/70'
                        : 'border-slate-200 bg-slate-50/70'
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <Crop
                        className={cn(
                          'h-4 w-4',
                          autoCrop ? 'text-emerald-700' : 'text-slate-500'
                        )}
                      />
                      <div>
                        <p className="text-xs font-extrabold text-slate-800">
                          Tự động cắt gọn lề (Auto-Crop)
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Loại bỏ viền thừa xung quanh chữ ký
                        </p>
                      </div>
                    </div>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-bold',
                        autoCrop
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      )}
                    >
                      {autoCrop ? 'Đang bật' : 'Tắt'}
                    </span>
                  </button>

                  {feedbackMsg && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800">
                      {feedbackMsg}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="space-y-2.5 border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      onClick={handleUseForSignPdf}
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#E5322D] py-3.5 text-sm font-bold text-white shadow-lg shadow-rose-500/25 transition-all hover:bg-[#d32823]"
                    >
                      <PenTool className="h-4 w-4" />
                      <span>Dùng ngay để Ký tên PDF</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadPng}
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                    >
                      <Download className="h-4 w-4 text-[#E5322D]" />
                      <span>Tải xuống PNG trong suốt</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveToVault}
                      className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 py-2.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100/70"
                    >
                      <BookmarkCheck className="h-4 w-4" />
                      <span>Lưu vào kho Chữ ký của tôi</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setThreshold(46);
                        setBoldness(55);
                        setInkColor('#0F4C81');
                        setAutoCrop(true);
                      }}
                      className="flex w-full cursor-pointer items-center justify-center gap-1.5 py-1 text-[11px] font-bold text-slate-500 hover:text-slate-800"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Đặt lại thông số mặc định</span>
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
