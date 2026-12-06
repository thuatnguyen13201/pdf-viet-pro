"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertCircle,
  Download,
  Eraser,
  Loader2,
  Palette,
  RefreshCw,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { BeforeAfterSlider } from "@/components/image/BeforeAfterSlider";
import { useUploadValidator } from "@/hooks/useUploadValidator";
import {
  canvasToBlob,
  composeCutoutBackground,
  loadImageFromUrl,
} from "@/lib/imageCanvasProcessing";
import { imageStudioService } from "@/services/imageStudioService";

const BG_PRESETS = [
  { id: "transparent", label: "Trong suốt", swatch: "checker" },
  { id: "#FFFFFF", label: "Nền trắng", swatch: "#FFFFFF" },
  { id: "#1D4ED8", label: "Xanh dương", swatch: "#1D4ED8" },
  { id: "#0F172A", label: "Tối chuyên nghiệp", swatch: "#0F172A" },
];

export default function RemoveBgPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { toolConfig, effectiveMaxMb, accessError, validateImageFile } =
    useUploadValidator("image-remove-bg");

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [cutoutImg, setCutoutImg] = useState<HTMLImageElement | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const composedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [bgColor, setBgColor] = useState<string>("transparent");
  const [feather, setFeather] = useState<number>(0);

  const [dragOver, setDragOver] = useState(false);
  const [runningAi, setRunningAi] = useState(false);
  const [progressText, setProgressText] = useState("Đang tải mô hình AI...");
  const [progressPct, setProgressPct] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (beforeUrl) URL.revokeObjectURL(beforeUrl);
    };
  }, [beforeUrl]);

  const handleSelectFile = useCallback(
    async (file: File) => {
      setErrorMsg(null);
      setNoticeMsg(null);
      const check = await validateImageFile(file);
      if (!check.valid) {
        setErrorMsg(check.error || "Tệp ảnh không hợp lệ.");
        return;
      }

      const rawUrl = URL.createObjectURL(file);
      setSourceFile(file);
      setBeforeUrl(rawUrl);
      setCutoutImg(null);
      setAfterUrl(null);
      setRunningAi(true);
      setProgressPct(8);
      setProgressText("Đang tải mô hình AI...");

      try {
        const { removeBackground } = await import("@imgly/background-removal");
        const resultBlob = await removeBackground(file, {
          output: { format: "image/png", quality: 1 },
          progress: (key: string, current: number, total: number) => {
            if (total > 0) {
              const pct = Math.min(98, Math.max(10, Math.round((current / total) * 100)));
              setProgressPct(pct);
            }
            if (key.includes("fetch")) {
              setProgressText("Đang tải mô hình AI...");
            } else {
              setProgressText("Đang tách chủ thể khỏi nền...");
            }
          },
        });

        const cutoutUrl = URL.createObjectURL(resultBlob);
        try {
          const loadedCutout = await loadImageFromUrl(cutoutUrl);
          setCutoutImg(loadedCutout);
          setProgressPct(100);
        } finally {
          URL.revokeObjectURL(cutoutUrl);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? `Không thể tách nền bằng AI: ${err.message}`
            : "Trình duyệt không thể tải mô hình AI xóa nền. Vui lòng kiểm tra kết nối mạng."
        );
      } finally {
        setRunningAi(false);
      }
    },
    [validateImageFile]
  );

  // Ghép màu nền & làm mượt viền ngay lập tức mỗi khi chọn nền hoặc kéo Feather
  useEffect(() => {
    if (!cutoutImg) return;
    const outCanvas = composeCutoutBackground(cutoutImg, {
      background: bgColor,
      feather,
    });
    composedCanvasRef.current = outCanvas;
    setAfterUrl(outCanvas.toDataURL("image/png"));
  }, [cutoutImg, bgColor, feather]);

  const handleDownload = async () => {
    const canvas = composedCanvasRef.current;
    if (!canvas || !sourceFile) return;
    setExporting(true);
    setErrorMsg(null);
    try {
      const blob = await canvasToBlob(canvas, "image/png", 1);
      const stem = sourceFile.name.replace(/\.[^.]+$/, "");
      const outName = `${stem}_xoa_nen.png`;
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = dlUrl;
      a.download = outName;
      a.click();
      URL.revokeObjectURL(dlUrl);

      await imageStudioService
        .recordHistory({
          toolSlug: "image-remove-bg",
          actionSummary: `Xóa nền ảnh AI: ${sourceFile.name}`,
          metadata: { background: bgColor, feather },
          outputBlob: blob,
          outputFilename: outName,
        })
        .catch(() => null);
      setNoticeMsg(`Đã tải xuống ${outName} và lưu vào Lịch sử xử lý.`);
    } catch {
      setErrorMsg("Không thể xuất tệp PNG.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F8FAFC] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-7xl">
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6 flex flex-wrap items-center justify-between gap-4"
        >
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-bold text-[#E5322D]">
              <Sparkles className="h-3.5 w-3.5" />
              Image Studio · AI Mới
            </span>
            <h1 className="mt-2 text-2xl font-extrabold text-slate-900 sm:text-3xl">
              {toolConfig?.name || "Xóa nền ảnh AI"}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Nhận diện chủ thể (người, sản phẩm, con dấu) và tách sạch phông nền ngay trên trình
              duyệt, không cần API key.
            </p>
          </div>
          {sourceFile && !runningAi && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Chọn ảnh khác</span>
            </button>
          )}
        </motion.div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleSelectFile(f);
            e.target.value = "";
          }}
        />

        {accessError && (
          <div className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-5 w-5 shrink-0 text-amber-600" />
              <span>{accessError}</span>
            </div>
            {accessError.includes("Thành viên") && (
              <Link
                href="/login?next=/xoa-nen-anh"
                className="shrink-0 rounded-xl bg-[#E5322D] px-4 py-2 text-xs font-bold text-white"
              >
                Đăng nhập ngay
              </Link>
            )}
          </div>
        )}

        {!beforeUrl ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleSelectFile(f);
            }}
            className={`mx-auto max-w-3xl rounded-3xl border-2 border-dashed bg-white p-12 text-center shadow-sm transition sm:p-16 ${
              dragOver ? "border-[#E5322D] bg-red-50/40" : "border-slate-300 hover:border-[#E5322D]/60"
            }`}
          >
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl bg-red-50 text-[#E5322D]">
              <Eraser className="h-10 w-10" />
            </div>
            <h2 className="mt-5 text-lg font-bold text-slate-900">Kéo thả ảnh cần xóa nền vào đây</h2>
            <p className="mt-1.5 text-xs text-slate-500">
              Hỗ trợ JPG, JPEG, PNG, WEBP · Dung lượng tối đa {effectiveMaxMb} MB
            </p>
            <button
              type="button"
              disabled={Boolean(accessError)}
              onClick={() => fileInputRef.current?.click()}
              className="mt-6 inline-flex items-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-[#c92824] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <UploadCloud className="h-5 w-5" />
              <span>Chọn tệp ảnh</span>
            </button>
            {errorMsg && <p className="mt-4 text-xs font-semibold text-red-600">{errorMsg}</p>}
          </motion.div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Xem trước nền ca-rô Before/After */}
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-8">
              {runningAi ? (
                <div className="flex h-96 flex-col items-center justify-center rounded-2xl border border-slate-100 bg-slate-50 px-6 text-center">
                  <Loader2 className="h-10 w-10 animate-spin text-[#E5322D]" />
                  <p className="mt-4 text-sm font-bold text-slate-900">{progressText}</p>
                  <div className="mt-3 h-2.5 w-full max-w-sm overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-[#E5322D] transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    {progressPct}% · Mô hình chạy hoàn toàn trên thiết bị của bạn
                  </p>
                </div>
              ) : afterUrl ? (
                <BeforeAfterSlider
                  beforeSrc={beforeUrl}
                  afterSrc={afterUrl}
                  beforeLabel="Ảnh gốc"
                  afterLabel="Đã tách nền"
                  checkerboard={bgColor === "transparent"}
                />
              ) : (
                <div className="flex h-80 flex-col items-center justify-center rounded-2xl bg-red-50/40 p-6 text-center text-sm text-red-700">
                  <AlertCircle className="mb-2 h-8 w-8" />
                  <p>{errorMsg || "Không thể hoàn tất tách nền cho ảnh này."}</p>
                </div>
              )}
            </div>

            {/* Sidebar sau khi tách nền */}
            <div className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-4">
              <div className="space-y-5">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Palette className="h-4 w-4 text-[#E5322D]" />
                  <h2 className="text-sm font-bold text-slate-900">Tùy chỉnh Hậu kỳ</h2>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700">Thay màu nền nhanh</label>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {BG_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={!cutoutImg}
                        onClick={() => setBgColor(p.id)}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                          bgColor === p.id
                            ? "border-[#E5322D] bg-red-50/70 text-slate-900"
                            : "border-slate-200 text-slate-700 hover:bg-slate-50"
                        } disabled:opacity-40`}
                      >
                        <span
                          className="h-4 w-4 shrink-0 rounded-md border border-slate-300"
                          style={
                            p.swatch === "checker"
                              ? {
                                  backgroundImage:
                                    "linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)",
                                  backgroundSize: "8px 8px",
                                }
                              : { backgroundColor: p.swatch }
                          }
                        />
                        <span className="truncate">{p.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="mt-3 flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2">
                    <span className="text-xs font-medium text-slate-700">Màu nền tùy chọn</span>
                    <input
                      type="color"
                      disabled={!cutoutImg}
                      value={bgColor === "transparent" ? "#ffffff" : bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="h-7 w-10 cursor-pointer rounded border-0 bg-transparent"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold text-slate-700">
                    <span>Làm mượt viền (Feather edge)</span>
                    <span className="text-[#E5322D]">{feather} px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={8}
                    step={1}
                    disabled={!cutoutImg}
                    value={feather}
                    onChange={(e) => setFeather(Number(e.target.value))}
                    className="mt-1.5 w-full accent-[#E5322D]"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Giảm răng cưa ở vùng rìa tóc hoặc cạnh chủ thể.
                  </p>
                </div>

                {errorMsg && (
                  <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                    {errorMsg}
                  </p>
                )}
                {noticeMsg && (
                  <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                    {noticeMsg}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={!afterUrl || exporting || runningAi}
                onClick={handleDownload}
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#E5322D] px-6 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#c92824] disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                <span>
                  {bgColor === "transparent"
                    ? "Tải PNG nền trong suốt"
                    : "Tải PNG đã ghép nền mới"}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
