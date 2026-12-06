"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertCircle,
  Download,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { BeforeAfterSlider } from "@/components/image/BeforeAfterSlider";
import { useUploadValidator } from "@/hooks/useUploadValidator";
import {
  canvasToBlob,
  loadImageFromUrl,
  processSharpenImage,
} from "@/lib/imageCanvasProcessing";
import { imageStudioService } from "@/services/imageStudioService";

type PresetKey = "light" | "standard" | "ultra";

const PRESETS: Record<
  PresetKey,
  { label: string; desc: string; strength: number; contrast: number; denoise: number }
> = {
  light: {
    label: "Nhẹ (Tự nhiên)",
    desc: "Giữ vân da & màu sắc tự nhiên",
    strength: 30,
    contrast: 8,
    denoise: 15,
  },
  standard: {
    label: "Tiêu chuẩn (Khuyên dùng)",
    desc: "Cân bằng độ nét và chi tiết",
    strength: 62,
    contrast: 18,
    denoise: 25,
  },
  ultra: {
    label: "Cực nét (Tài liệu/Chữ)",
    desc: "Làm rõ chữ mờ, hóa đơn, văn bản",
    strength: 92,
    contrast: 32,
    denoise: 35,
  },
};

export default function SharpenImagePage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { toolConfig, effectiveMaxMb, accessError, validateImageFile } =
    useUploadValidator("image-sharpen");

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [outputDims, setOutputDims] = useState<{ w: number; h: number } | null>(null);
  const processedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [preset, setPreset] = useState<PresetKey>("standard");
  const [strength, setStrength] = useState(62);
  const [contrast, setContrast] = useState(18);
  const [denoise, setDenoise] = useState(25);
  const [upscale2x, setUpscale2x] = useState(false);

  const [dragOver, setDragOver] = useState(false);
  const [processing, setProcessing] = useState(false);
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
      const objectUrl = URL.createObjectURL(file);
      try {
        const img = await loadImageFromUrl(objectUrl);
        setSourceFile(file);
        setBeforeUrl(objectUrl);
        setSourceImg(img);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        setErrorMsg(err instanceof Error ? err.message : "Không thể tải ảnh lên Canvas.");
      }
    },
    [validateImageFile]
  );

  // Xử lý Canvas thời gian thực mỗi khi thông số thay đổi (debounce nhẹ 60ms)
  useEffect(() => {
    if (!sourceImg) return;
    let cancelled = false;
    setProcessing(true);
    const timer = window.setTimeout(() => {
      try {
        const outCanvas = processSharpenImage(sourceImg, {
          strength,
          contrast,
          denoise,
          upscale2x,
        });
        if (cancelled) return;
        processedCanvasRef.current = outCanvas;
        setOutputDims({ w: outCanvas.width, h: outCanvas.height });
        setAfterUrl(outCanvas.toDataURL("image/png"));
      } catch {
        if (!cancelled) setErrorMsg("Lỗi khi xử lý điểm ảnh Canvas.");
      } finally {
        if (!cancelled) setProcessing(false);
      }
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sourceImg, strength, contrast, denoise, upscale2x]);

  const applyPreset = (key: PresetKey) => {
    setPreset(key);
    setStrength(PRESETS[key].strength);
    setContrast(PRESETS[key].contrast);
    setDenoise(PRESETS[key].denoise);
  };

  const handleExport = async (format: "png" | "jpg") => {
    const canvas = processedCanvasRef.current;
    if (!canvas || !sourceFile) return;
    setExporting(true);
    setErrorMsg(null);
    try {
      const mime = format === "jpg" ? "image/jpeg" : "image/png";
      const blob = await canvasToBlob(canvas, mime, 0.92);
      const stem = sourceFile.name.replace(/\.[^.]+$/, "");
      const outName = `${stem}_sac_net.${format}`;

      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = dlUrl;
      a.download = outName;
      a.click();
      URL.revokeObjectURL(dlUrl);

      await imageStudioService
        .recordHistory({
          toolSlug: "image-sharpen",
          actionSummary: `Làm nét ảnh (${format.toUpperCase()}): ${sourceFile.name}`,
          metadata: { strength, contrast, denoise, upscale2x },
          outputBlob: blob,
          outputFilename: outName,
        })
        .catch(() => null);
      setNoticeMsg(`Đã tải xuống ${outName} và lưu vào Lịch sử xử lý.`);
    } catch {
      setErrorMsg("Không thể xuất tệp ảnh đầu ra.");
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
              Image Studio · Tiện ích
            </span>
            <h1 className="mt-2 text-2xl font-extrabold text-slate-900 sm:text-3xl">
              {toolConfig?.name || "Làm nét & Khôi phục ảnh"}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Khử mờ, tăng độ sắc nét chi tiết cho ảnh chụp tài liệu, hóa đơn và chân dung theo thời
              gian thực ngay trên trình duyệt.
            </p>
          </div>
          {sourceFile && (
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
                href="/login?next=/lam-net-anh"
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
              <ImageIcon className="h-10 w-10" />
            </div>
            <h2 className="mt-5 text-lg font-bold text-slate-900">Kéo thả ảnh cần làm nét vào đây</h2>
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
            {errorMsg && (
              <p className="mt-4 text-xs font-semibold text-red-600">{errorMsg}</p>
            )}
          </motion.div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Vùng xem trước Before / After */}
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-8">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-600">
                  <span className="font-bold text-slate-900">{sourceFile?.name}</span>
                  {outputDims && (
                    <span className="ml-2 text-slate-500">
                      · Đầu ra: {outputDims.w} × {outputDims.h} px
                    </span>
                  )}
                </div>
                {processing && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E5322D]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Đang tái tạo điểm ảnh...
                  </span>
                )}
              </div>

              {afterUrl ? (
                <BeforeAfterSlider
                  beforeSrc={beforeUrl}
                  afterSrc={afterUrl}
                  beforeLabel="Ảnh gốc"
                  afterLabel="Đã làm nét"
                />
              ) : (
                <div className="flex h-80 items-center justify-center rounded-2xl bg-slate-100">
                  <Loader2 className="h-8 w-8 animate-spin text-[#E5322D]" />
                </div>
              )}
            </div>

            {/* Sidebar cấu hình */}
            <div className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-4">
              <div className="space-y-5">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <SlidersHorizontal className="h-4 w-4 text-[#E5322D]" />
                  <h2 className="text-sm font-bold text-slate-900">Tinh chỉnh Làm nét</h2>
                </div>

                {/* 3 mức chọn nhanh */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-700">Chế độ nhanh</label>
                  <div className="grid gap-2">
                    {(Object.keys(PRESETS) as PresetKey[]).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => applyPreset(k)}
                        className={`rounded-xl border px-3 py-2 text-left transition ${
                          preset === k
                            ? "border-[#E5322D] bg-red-50/70 text-slate-900"
                            : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <div className="text-xs font-bold">{PRESETS[k].label}</div>
                        <div className="text-[11px] text-slate-500">{PRESETS[k].desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Sliders */}
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-xs font-semibold text-slate-700">
                      <span>Độ sắc nét (Unsharp Mask)</span>
                      <span className="text-[#E5322D]">{strength}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={strength}
                      onChange={(e) => setStrength(Number(e.target.value))}
                      className="mt-1.5 w-full accent-[#E5322D]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-semibold text-slate-700">
                      <span>Tăng tương phản (Contrast)</span>
                      <span className="text-[#E5322D]">
                        {contrast > 0 ? `+${contrast}%` : `${contrast}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-20}
                      max={50}
                      value={contrast}
                      onChange={(e) => setContrast(Number(e.target.value))}
                      className="mt-1.5 w-full accent-[#E5322D]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-semibold text-slate-700">
                      <span>Khử nhiễu (Denoise)</span>
                      <span className="text-[#E5322D]">{denoise}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={denoise}
                      onChange={(e) => setDenoise(Number(e.target.value))}
                      className="mt-1.5 w-full accent-[#E5322D]"
                    />
                  </div>

                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs">
                    <div>
                      <span className="font-bold text-slate-800">Phóng to độ phân giải (2x)</span>
                      <p className="text-[11px] text-slate-500">Nhân đôi kích thước điểm ảnh</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={upscale2x}
                      onChange={(e) => setUpscale2x(e.target.checked)}
                      className="h-4 w-4 accent-[#E5322D]"
                    />
                  </label>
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

              {/* Xuất file PNG / JPG */}
              <div className="mt-6 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={!afterUrl || exporting}
                  onClick={() => handleExport("png")}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E5322D] px-4 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-[#c92824] disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  <span>Tải PNG gốc</span>
                </button>
                <button
                  type="button"
                  disabled={!afterUrl || exporting}
                  onClick={() => handleExport("jpg")}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-bold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  <span>Tải JPG nhẹ</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
