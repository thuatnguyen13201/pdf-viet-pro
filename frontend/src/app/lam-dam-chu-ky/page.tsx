"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  BookmarkCheck,
  Crop,
  Download,
  Loader2,
  PenTool,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { BeforeAfterSlider } from "@/components/image/BeforeAfterSlider";
import { useSessionState } from "@/hooks/useGuestSession";
import { useUploadValidator } from "@/hooks/useUploadValidator";
import {
  canvasToBlob,
  loadImageFromUrl,
  processSignatureImage,
  type SignatureOptions,
} from "@/lib/imageCanvasProcessing";
import { ApiClientError } from "@/services/apiClient";
import { imageStudioService } from "@/services/imageStudioService";

const INK_CHOICES: Array<{
  id: SignatureOptions["inkColor"];
  label: string;
  dot: string;
}> = [
  { id: "original", label: "Giữ màu mực gốc", dot: "linear-gradient(135deg,#334155,#64748b)" },
  { id: "#0F4C81", label: "Xanh bút bi (#0F4C81)", dot: "#0F4C81" },
  { id: "#000000", label: "Đen tuyền (#000000)", dot: "#000000" },
  { id: "#D32F2F", label: "Đỏ con dấu (#D32F2F)", dot: "#D32F2F" },
];

export default function SignatureBoldPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { user } = useSessionState();
  const { toolConfig, effectiveMaxMb, accessError, validateImageFile } =
    useUploadValidator("signature-bold");

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const processedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [threshold, setThreshold] = useState(185);
  const [boldness, setBoldness] = useState(55);
  const [inkColor, setInkColor] = useState<SignatureOptions["inkColor"]>("#0F4C81");
  const [autoCrop, setAutoCrop] = useState(true);

  const [dragOver, setDragOver] = useState(false);
  const [savingVault, setSavingVault] = useState(false);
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
        setErrorMsg(check.error || "Tệp ảnh chữ ký không hợp lệ.");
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
        setErrorMsg(err instanceof Error ? err.message : "Không thể tải ảnh chữ ký.");
      }
    },
    [validateImageFile]
  );

  // Tách nền giấy + làm đậm chữ ký thời gian thực
  useEffect(() => {
    if (!sourceImg) return;
    const timer = window.setTimeout(() => {
      try {
        const canvas = processSignatureImage(sourceImg, {
          threshold,
          boldness,
          inkColor,
          autoCrop,
        });
        processedCanvasRef.current = canvas;
        setAfterUrl(canvas.toDataURL("image/png"));
      } catch {
        setErrorMsg("Lỗi khi tách nền và làm đậm chữ ký.");
      }
    }, 45);
    return () => window.clearTimeout(timer);
  }, [sourceImg, threshold, boldness, inkColor, autoCrop]);

  const handleDownloadPng = async () => {
    const canvas = processedCanvasRef.current;
    if (!canvas || !sourceFile) return;
    setExporting(true);
    setErrorMsg(null);
    try {
      const blob = await canvasToBlob(canvas, "image/png", 1);
      const stem = sourceFile.name.replace(/\.[^.]+$/, "");
      const outName = `${stem}_chu_ky_trong_suot.png`;
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = dlUrl;
      a.download = outName;
      a.click();
      URL.revokeObjectURL(dlUrl);

      await imageStudioService
        .recordHistory({
          toolSlug: "signature-bold",
          actionSummary: `Làm đậm chữ ký PNG: ${sourceFile.name}`,
          metadata: { threshold, boldness, inkColor, autoCrop },
          outputBlob: blob,
          outputFilename: outName,
        })
        .catch(() => null);
      setNoticeMsg(`Đã tải xuống ${outName} nền trong suốt.`);
    } catch {
      setErrorMsg("Không thể xuất tệp PNG.");
    } finally {
      setExporting(false);
    }
  };

  const handleSaveToVault = async () => {
    const canvas = processedCanvasRef.current;
    if (!canvas || !sourceFile) return;
    if (!user) {
      setErrorMsg("Bạn cần đăng nhập tài khoản để lưu chữ ký vào kho cá nhân.");
      return;
    }
    setSavingVault(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const blob = await canvasToBlob(canvas, "image/png", 1);
      const defaultName = sourceFile.name.replace(/\.[^.]+$/, "").slice(0, 60) || "Chữ ký điện tử";
      await imageStudioService.saveSignature(defaultName, blob);
      await imageStudioService
        .recordHistory({
          toolSlug: "signature-bold",
          actionSummary: `Lưu chữ ký vào kho cá nhân: ${defaultName}`,
          metadata: { inkColor, autoCrop },
        })
        .catch(() => null);
      setNoticeMsg("Đã lưu chữ ký vào Kho Chữ ký của tôi! Bạn có thể dùng lại bất kỳ lúc nào.");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : "Không thể lưu chữ ký vào kho cá nhân."
      );
    } finally {
      setSavingVault(false);
    }
  };

  const handleUseForSigningPdf = async () => {
    const canvas = processedCanvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL("image/png");
      sessionStorage.setItem(
        "pdfviet_pending_signature",
        JSON.stringify({
          dataUrl,
          width: canvas.width,
          height: canvas.height,
          name: sourceFile?.name.replace(/\.[^.]+$/, "") || "chu-ky",
        })
      );
      router.push("/ky-ten-pdf?from=signature-studio");
    } catch {
      setErrorMsg("Không thể chuyển dữ liệu chữ ký sang trang Ký tên PDF.");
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
              Image Studio · Tiện ích Văn phòng
            </span>
            <h1 className="mt-2 text-2xl font-extrabold text-slate-900 sm:text-3xl">
              {toolConfig?.name || "Làm đậm & Tách nền Chữ ký"}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Loại bỏ 100% nền giấy tối/xám, làm đậm nét mực và đổi màu mực để tạo chữ ký PNG trong
              suốt sẵn sàng chèn vào PDF.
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
                href="/login?next=/lam-dam-chu-ky"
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
              <PenTool className="h-10 w-10" />
            </div>
            <h2 className="mt-5 text-lg font-bold text-slate-900">
              Kéo thả ảnh chụp chữ ký trên giấy vào đây
            </h2>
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
              <span>Chọn ảnh chữ ký</span>
            </button>
            {errorMsg && <p className="mt-4 text-xs font-semibold text-red-600">{errorMsg}</p>}
          </motion.div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Xem trước Before/After trên nền ca-rô */}
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-8">
              {afterUrl ? (
                <BeforeAfterSlider
                  beforeSrc={beforeUrl}
                  afterSrc={afterUrl}
                  beforeLabel="Ảnh chữ ký gốc"
                  afterLabel="Chữ ký trong suốt"
                  checkerboard
                />
              ) : (
                <div className="flex h-80 items-center justify-center rounded-2xl bg-slate-100">
                  <Loader2 className="h-8 w-8 animate-spin text-[#E5322D]" />
                </div>
              )}
            </div>

            {/* Sidebar tinh chỉnh & Tích hợp ký PDF */}
            <div className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-4">
              <div className="space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <SlidersHorizontal className="h-4 w-4 text-[#E5322D]" />
                  <h2 className="text-sm font-bold text-slate-900">Tinh chỉnh Chữ ký</h2>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold text-slate-700">
                    <span>Ngưỡng lọc nền giấy</span>
                    <span className="text-[#E5322D]">{threshold}</span>
                  </div>
                  <input
                    type="range"
                    min={80}
                    max={245}
                    value={threshold}
                    onChange={(e) => setThreshold(Number(e.target.value))}
                    className="mt-1.5 w-full accent-[#E5322D]"
                  />
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Giảm để loại bóng xám mạnh hơn; tăng để giữ các nét mảnh nhạt.
                  </p>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold text-slate-700">
                    <span>Độ đậm nét mực (Ink Boldness)</span>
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

                <div>
                  <label className="text-xs font-semibold text-slate-700">Màu mực chữ ký</label>
                  <div className="mt-2 grid gap-1.5">
                    {INK_CHOICES.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setInkColor(c.id)}
                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                          inkColor === c.id
                            ? "border-[#E5322D] bg-red-50/70 text-slate-900"
                            : "border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <span
                          className="h-4 w-4 shrink-0 rounded-full border border-slate-300"
                          style={{ background: c.dot }}
                        />
                        <span>{c.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setAutoCrop((v) => !v)}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                    autoCrop
                      ? "border-[#E5322D] bg-red-50/60 text-slate-900"
                      : "border-slate-200 bg-slate-50 text-slate-600"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Crop className="h-4 w-4 text-[#E5322D]" />
                    Tự động cắt gọn lề (Auto-Crop)
                  </span>
                  <span>{autoCrop ? "Đang bật" : "Đã tắt"}</span>
                </button>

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

              <div className="mt-6 space-y-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={!afterUrl || exporting}
                  onClick={handleDownloadPng}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  <span>Tải xuống PNG trong suốt</span>
                </button>

                <button
                  type="button"
                  disabled={!afterUrl || savingVault}
                  onClick={handleSaveToVault}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-bold text-[#1769D2] hover:bg-blue-100 disabled:opacity-50"
                >
                  {savingVault ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <BookmarkCheck className="h-4 w-4" />
                  )}
                  <span>
                    {user ? "Lưu vào kho Chữ ký của tôi" : "Đăng nhập để lưu vào kho Chữ ký"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!afterUrl}
                  onClick={handleUseForSigningPdf}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#c92824] disabled:opacity-50"
                >
                  <span>Dùng ngay để Ký tên PDF</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
