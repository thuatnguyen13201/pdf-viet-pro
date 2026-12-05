import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Eraser,
  ImagePlus,
  Loader2,
  PenTool,
  Type,
  X,
} from 'lucide-react';
import {
  removeWhiteBackground,
  renderTypedSignature,
  trimTransparentCanvas,
  type SavedSignature,
} from '../utils/pdfSigner';
import { cn } from '../utils/cn';

interface SignatureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (signature: SavedSignature) => void;
}

const INK_COLORS = [
  { id: 'black', label: 'Đen', hex: '#0F172A' },
  { id: 'blue', label: 'Xanh dương', hex: '#1D4ED8' },
  { id: 'red', label: 'Đỏ', hex: '#DC2626' },
];

const CURSIVE_FONTS = [
  {
    id: 'dancing',
    label: 'Thanh lịch',
    family: '"Dancing Script", cursive',
  },
  {
    id: 'pacifico',
    label: 'Nét bút mềm',
    family: '"Pacifico", cursive',
  },
  {
    id: 'caveat',
    label: 'Tự nhiên',
    family: '"Caveat", cursive',
  },
];

export function SignatureModal({
  isOpen,
  onClose,
  onCreate,
}: SignatureModalProps) {
  const [tab, setTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [inkColor, setInkColor] = useState('#0F172A');
  const [strokeWidth, setStrokeWidth] = useState(3.5);

  // Draw tab state
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const [hasDrawn, setHasDrawn] = useState(false);

  // Type tab state
  const [typedName, setTypedName] = useState('Nguyễn Minh Anh');
  const [selectedFont, setSelectedFont] = useState(CURSIVE_FONTS[0].family);

  // Upload tab state
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [whiteThreshold, setWhiteThreshold] = useState(222);
  const [cleanedPreview, setCleanedPreview] = useState<{
    dataUrl: string;
    aspectRatio: number;
  } | null>(null);
  const [isProcessingUpload, setIsProcessingUpload] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const clearDrawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  useEffect(() => {
    if (!isOpen) return;
    setHasDrawn(false);
  }, [isOpen]);

  useEffect(() => {
    if (!uploadedFile) return;
    let cancelled = false;
    setIsProcessingUpload(true);
    removeWhiteBackground(uploadedFile, whiteThreshold)
      .then((res) => {
        if (!cancelled) setCleanedPreview(res);
      })
      .catch(() => {
        if (!cancelled) setCleanedPreview(null);
      })
      .finally(() => {
        if (!cancelled) setIsProcessingUpload(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uploadedFile, whiteThreshold]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    isDrawingRef.current = true;
    lastPointRef.current = pt;

    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.fillStyle = inkColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, strokeWidth, 0, Math.PI * 2);
      ctx.fill();
    }
    setHasDrawn(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !lastPointRef.current) return;
    const pt = getCanvasPoint(e);
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = strokeWidth * 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    }
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const canCreate =
    (tab === 'draw' && hasDrawn) ||
    (tab === 'type' && typedName.trim().length > 0) ||
    (tab === 'upload' && cleanedPreview !== null);

  const handleSave = async () => {
    if (!canCreate) return;
    setIsSaving(true);
    try {
      if (tab === 'draw') {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const trimmed = trimTransparentCanvas(canvas, 14);
        onCreate({
          id: `sig-${Date.now()}`,
          label: 'Chữ ký vẽ tay',
          dataUrl: trimmed.dataUrl,
          aspectRatio: trimmed.aspectRatio,
        });
      } else if (tab === 'type') {
        const rendered = await renderTypedSignature(
          typedName,
          selectedFont,
          inkColor
        );
        onCreate({
          id: `sig-${Date.now()}`,
          label: typedName.trim(),
          dataUrl: rendered.dataUrl,
          aspectRatio: rendered.aspectRatio,
        });
      } else if (cleanedPreview) {
        onCreate({
          id: `sig-${Date.now()}`,
          label: uploadedFile?.name.replace(/\.[^.]+$/, '') || 'Chữ ký ảnh',
          dataUrl: cleanedPreview.dataUrl,
          aspectRatio: cleanedPreview.aspectRatio,
        });
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/45 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            className="relative z-10 w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-7"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng hộp thoại tạo chữ ký"
              className="absolute top-5 right-5 flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>

            <h2 className="text-xl font-extrabold text-slate-900">
              Tạo chữ ký điện tử của bạn
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Chọn 1 trong 3 cách bên dưới để tạo chữ ký sắc nét nền trong suốt
            </p>

            {/* 3 Tabs */}
            <div className="mt-5 grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1">
              {[
                { id: 'draw' as const, label: 'Vẽ tay trực tiếp', icon: PenTool },
                { id: 'type' as const, label: 'Nhập tên nghệ thuật', icon: Type },
                { id: 'upload' as const, label: 'Tải ảnh chữ ký', icon: ImagePlus },
              ].map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={cn(
                      'relative flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition-colors',
                      active
                        ? 'text-slate-900'
                        : 'text-slate-500 hover:text-slate-800'
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="sig-modal-tab"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-white shadow-xs ring-1 ring-slate-200/70"
                      />
                    )}
                    <Icon className="relative z-10 h-3.5 w-3.5 text-[#E5322D]" />
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Color Swatches (Draw & Type) */}
            {tab !== 'upload' && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-600">Màu mực:</span>
                  {INK_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setInkColor(c.hex)}
                      title={c.label}
                      className={cn(
                        'flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 transition-transform',
                        inkColor === c.hex
                          ? 'scale-110 border-[#E5322D]'
                          : 'border-white ring-1 ring-slate-300'
                      )}
                      style={{ backgroundColor: c.hex }}
                    >
                      {inkColor === c.hex && (
                        <Check className="h-3.5 w-3.5 text-white" />
                      )}
                    </button>
                  ))}
                </div>

                {tab === 'draw' && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500">
                      Nét bút:
                    </span>
                    {[
                      { w: 2.5, label: 'Mảnh' },
                      { w: 3.8, label: 'Vừa' },
                      { w: 5.5, label: 'Đậm' },
                    ].map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => setStrokeWidth(s.w)}
                        className={cn(
                          'cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-bold',
                          strokeWidth === s.w
                            ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                            : 'border-slate-200 bg-white text-slate-600'
                        )}
                      >
                        {s.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={clearDrawCanvas}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:border-rose-200 hover:text-[#E5322D]"
                    >
                      <Eraser className="h-3 w-3" />
                      <span>Xóa nét</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Tab Content */}
            <div className="mt-4">
              {tab === 'draw' && (
                <div className="relative overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70">
                  <canvas
                    ref={canvasRef}
                    width={960}
                    height={360}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    style={{ touchAction: 'none' }}
                    className="h-52 w-full cursor-crosshair bg-white sm:h-56"
                  />
                  {!hasDrawn && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm font-medium text-slate-400">
                      Ký trực tiếp bằng chuột hoặc ngón tay vào khung này
                    </div>
                  )}
                </div>
              )}

              {tab === 'type' && (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={typedName}
                    onChange={(e) => setTypedName(e.target.value)}
                    placeholder="Nhập họ tên chữ ký của bạn..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#E5322D]"
                  />

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {CURSIVE_FONTS.map((font) => {
                      const active = selectedFont === font.family;
                      return (
                        <button
                          key={font.id}
                          type="button"
                          onClick={() => setSelectedFont(font.family)}
                          className={cn(
                            'flex cursor-pointer flex-col items-center justify-center rounded-2xl border p-4 text-center transition-all',
                            active
                              ? 'border-[#E5322D] bg-rose-50/45 ring-2 ring-rose-500/15'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          )}
                        >
                          <span
                            style={{
                              fontFamily: font.family,
                              color: inkColor,
                            }}
                            className="line-clamp-1 text-2xl font-bold sm:text-3xl"
                          >
                            {typedName.trim() || 'Chữ ký mẫu'}
                          </span>
                          <span className="mt-2 text-[11px] font-semibold text-slate-500">
                            {font.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {tab === 'upload' && (
                <div className="space-y-4">
                  <input
                    ref={uploadInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setUploadedFile(f);
                      e.target.value = '';
                    }}
                  />

                  {!uploadedFile ? (
                    <button
                      type="button"
                      onClick={() => uploadInputRef.current?.click()}
                      className="flex h-48 w-full cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center hover:border-[#E5322D] hover:bg-rose-50/30"
                    >
                      <ImagePlus className="mb-2 h-8 w-8 text-[#E5322D]" />
                      <p className="text-sm font-bold text-slate-800">
                        Chọn ảnh chữ ký chụp trên giấy trắng hoặc ảnh PNG
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        PDF VIỆT PRO sẽ tự động lọc bỏ nền trắng thành nền trong suốt
                      </p>
                    </button>
                  ) : (
                    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <span className="truncate text-xs font-bold text-slate-700">
                          {uploadedFile.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => uploadInputRef.current?.click()}
                          className="cursor-pointer text-xs font-bold text-[#E5322D] hover:underline"
                        >
                          Chọn ảnh khác
                        </button>
                      </div>

                      <div className="flex h-36 items-center justify-center rounded-xl border border-slate-200 bg-[linear-gradient(45deg,#f1f5f9_25%,transparent_25%,transparent_75%,#f1f5f9_75%),linear-gradient(45deg,#f1f5f9_25%,transparent_25%,transparent_75%,#f1f5f9_75%)] bg-[length:16px_16px] bg-[position:0_0,8px_8px] p-3">
                        {isProcessingUpload ? (
                          <Loader2 className="h-6 w-6 animate-spin text-[#E5322D]" />
                        ) : cleanedPreview ? (
                          <img
                            src={cleanedPreview.dataUrl}
                            alt="Chữ ký đã lọc nền"
                            className="max-h-28 object-contain"
                          />
                        ) : null}
                      </div>

                      <div className="flex items-center gap-3">
                        <label className="text-xs font-semibold text-slate-600">
                          Ngưỡng lọc nền trắng ({whiteThreshold}):
                        </label>
                        <input
                          type="range"
                          min={160}
                          max={250}
                          value={whiteThreshold}
                          onChange={(e) =>
                            setWhiteThreshold(Number(e.target.value))
                          }
                          className="flex-1 accent-[#E5322D]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={!canCreate || isSaving}
                onClick={handleSave}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#E5322D] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#d32823] disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Tạo &amp; Sử dụng chữ ký</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
