"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  PenTool,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useSessionState } from "@/hooks/useGuestSession";
import { ApiClientError } from "@/services/apiClient";
import { imageStudioService } from "@/services/imageStudioService";
import { pdfService } from "@/services/pdfService";
import type { PdfPreviewInfo, PdfProcessResult, SignatureItem } from "@/types";

function SignPdfInner() {
  const searchParams = useSearchParams();
  const { user } = useSessionState();

  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfPreview, setPdfPreview] = useState<PdfPreviewInfo | null>(null);
  const [targetPage, setTargetPage] = useState(1);

  const [sigDataUrl, setSigDataUrl] = useState<string | null>(null);
  const [sigName, setSigName] = useState("Chữ ký của tôi");
  const [savedSignatures, setSavedSignatures] = useState<SignatureItem[]>([]);

  // Tọa độ chuẩn PDF A4 (~595 x 842 pt)
  const [posX, setPosX] = useState(340);
  const [posY, setPosY] = useState(640);
  const [sigWidth, setSigWidth] = useState(170);
  const [sigHeight, setSigHeight] = useState(72);

  const [loadingPdf, setLoadingPdf] = useState(false);
  const [signing, setSigning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<PdfProcessResult | null>(null);

  // Tự động nhận chữ ký vừa xử lý từ /lam-dam-chu-ky
  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = sessionStorage.getItem("pdfviet_pending_signature");
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as {
          dataUrl: string;
          width: number;
          height: number;
          name?: string;
        };
        if (parsed.dataUrl) {
          setSigDataUrl(parsed.dataUrl);
          setSigName(parsed.name || "Chữ ký từ Image Studio");
          if (parsed.width > 0 && parsed.height > 0) {
            const aspect = parsed.height / parsed.width;
            setSigHeight(Math.max(36, Math.round(170 * aspect)));
          }
        }
      } catch {
        // ignore malformed cache
      }
    }
  }, [searchParams]);

  // Tải kho chữ ký cá nhân nếu đã đăng nhập
  useEffect(() => {
    if (!user) {
      setSavedSignatures([]);
      return;
    }
    imageStudioService
      .listSignatures()
      .then(setSavedSignatures)
      .catch(() => setSavedSignatures([]));
  }, [user]);

  const handleSelectPdf = async (file: File) => {
    setErrorMsg(null);
    setResult(null);
    setLoadingPdf(true);
    try {
      const info = await pdfService.previewPdfInfo(file);
      setPdfFile(file);
      setPdfPreview(info);
      setTargetPage(1);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Không thể đọc tệp PDF.");
    } finally {
      setLoadingPdf(false);
    }
  };

  const handleUploadSignatureFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setSigDataUrl(reader.result);
        setSigName(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSelectSavedSignature = async (item: SignatureItem) => {
    try {
      const resp = await fetch(pdfService.resolveDownloadUrl(item.image_url));
      const blob = await resp.blob();
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setSigDataUrl(reader.result);
          setSigName(item.name);
          if (item.width > 0 && item.height > 0) {
            setSigHeight(Math.max(36, Math.round(sigWidth * (item.height / item.width))));
          }
        }
      };
      reader.readAsDataURL(blob);
    } catch {
      setErrorMsg("Không thể tải ảnh chữ ký từ kho cá nhân.");
    }
  };

  const handleDeleteSavedSig = async (id: string) => {
    try {
      await imageStudioService.deleteSignature(id);
      setSavedSignatures((prev) => prev.filter((s) => s.id !== id));
    } catch {
      setErrorMsg("Không thể xóa chữ ký này.");
    }
  };

  const handleSignPdf = async () => {
    if (!pdfFile || !sigDataUrl) {
      setErrorMsg("Vui lòng chọn cả tệp PDF và hình ảnh chữ ký.");
      return;
    }
    setErrorMsg(null);
    setSigning(true);
    try {
      const sigBlob = await (await fetch(sigDataUrl)).blob();
      const sigFile = new File([sigBlob], "chu-ky.png", { type: "image/png" });
      const res = await pdfService.processTool({
        toolSlug: "add-image-pdf",
        files: [pdfFile, sigFile],
        options: {
          page_range: String(targetPage),
          x: posX,
          y: posY,
          width: sigWidth,
          height: sigHeight,
        },
      });
      setResult(res);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Ký tên PDF thất bại.");
    } finally {
      setSigning(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F8FAFC] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-bold text-[#E5322D]">
              <PenTool className="h-3.5 w-3.5" />
              PDF & Chữ ký điện tử
            </span>
            <h1 className="mt-2 text-2xl font-extrabold text-slate-900 sm:text-3xl">
              Ký tên & Chèn chữ ký vào PDF
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Bấm trực tiếp lên trang PDF để đặt vị trí chữ ký PNG trong suốt và xuất file PDF đã ký.
            </p>
          </div>
          <Link
            href="/lam-dam-chu-ky"
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            ← Làm đậm chữ ký mới
          </Link>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Cột trái: Xem trước trang PDF & đặt chữ ký */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-8">
            {!pdfPreview ? (
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 py-20 text-center transition hover:border-[#E5322D]">
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleSelectPdf(f);
                  }}
                />
                {loadingPdf ? (
                  <Loader2 className="h-10 w-10 animate-spin text-[#E5322D]" />
                ) : (
                  <FileText className="h-12 w-12 text-[#E5322D]" />
                )}
                <p className="mt-4 text-base font-bold text-slate-900">
                  {loadingPdf ? "Đang nạp trang PDF..." : "Chọn tệp PDF cần ký tên"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Tài liệu gốc được giữ nguyên vẹn và lưu trữ an toàn
                </p>
              </label>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs">
                    <span className="font-bold text-slate-900">{pdfPreview.filename}</span>
                    <span className="ml-2 text-slate-500">({pdfPreview.page_count} trang)</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <label className="font-semibold text-slate-600">Trang ký:</label>
                    <select
                      value={targetPage}
                      onChange={(e) => setTargetPage(Number(e.target.value))}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold"
                    >
                      {Array.from({ length: pdfPreview.page_count }, (_, i) => i + 1).map((p) => (
                        <option key={p} value={p}>
                          Trang {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Khung trang PDF click để chọn vị trí */}
                <div className="overflow-auto rounded-2xl border border-slate-200 bg-slate-100 p-4">
                  <div
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const clickX = ((e.clientX - rect.left) / rect.width) * 595;
                      const clickY = ((e.clientY - rect.top) / rect.height) * 842;
                      setPosX(Math.max(0, Math.min(540, Math.round(clickX - sigWidth / 2))));
                      setPosY(Math.max(0, Math.min(800, Math.round(clickY - sigHeight / 2))));
                    }}
                    className="relative mx-auto w-full max-w-[595px] cursor-crosshair bg-white shadow-md"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={pdfService.resolveDownloadUrl(
                        `/api/v1/pdf/preview/${pdfPreview.file_id}/page/${targetPage}?token=${encodeURIComponent(
                          pdfPreview.preview_token
                        )}&dpi=110`
                      )}
                      alt={`Trang ${targetPage}`}
                      className="block w-full select-none"
                      draggable={false}
                    />
                    {sigDataUrl && (
                      <div
                        className="pointer-events-none absolute border-2 border-dashed border-[#E5322D] bg-white/10"
                        style={{
                          left: `${(posX / 595) * 100}%`,
                          top: `${(posY / 842) * 100}%`,
                          width: `${(sigWidth / 595) * 100}%`,
                          height: `${(sigHeight / 842) * 100}%`,
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={sigDataUrl}
                          alt="Chữ ký xem trước"
                          className="h-full w-full object-contain"
                        />
                      </div>
                    )}
                  </div>
                </div>
                <p className="text-center text-xs text-slate-500">
                  Nhấp chuột trực tiếp vào vị trí trên trang PDF để dời chữ ký
                </p>
              </div>
            )}
          </div>

          {/* Cột phải: Chọn chữ ký & Tọa độ */}
          <div className="space-y-4 lg:col-span-4">
            <Card>
              <h2 className="text-sm font-bold text-slate-900">1. Chữ ký đang chọn</h2>
              {sigDataUrl ? (
                <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={sigDataUrl}
                    alt={sigName}
                    className="mx-auto max-h-24 object-contain"
                  />
                  <p className="mt-2 text-xs font-semibold text-slate-700">{sigName}</p>
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">Chưa có chữ ký nào được chọn.</p>
              )}

              <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <UploadCloud className="h-4 w-4 text-[#E5322D]" />
                <span>Tải ảnh chữ ký PNG khác</span>
                <input
                  type="file"
                  accept=".png,.webp,.jpg,.jpeg,image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadSignatureFile(f);
                  }}
                />
              </label>

              {user && savedSignatures.length > 0 && (
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="text-xs font-bold text-slate-700">Kho Chữ ký của tôi</p>
                  <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto">
                    {savedSignatures.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => void handleSelectSavedSignature(s)}
                          className="flex-1 truncate text-left font-semibold text-slate-800 hover:text-[#E5322D]"
                        >
                          {s.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSavedSig(s.id)}
                          className="text-slate-400 hover:text-red-600"
                          title="Xóa chữ ký"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>

            <Card>
              <h2 className="text-sm font-bold text-slate-900">2. Kích thước & Vị trí (pt)</h2>
              <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="text-slate-500">Tọa độ X</label>
                  <input
                    type="number"
                    value={posX}
                    onChange={(e) => setPosX(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                  />
                </div>
                <div>
                  <label className="text-slate-500">Tọa độ Y</label>
                  <input
                    type="number"
                    value={posY}
                    onChange={(e) => setPosY(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                  />
                </div>
                <div>
                  <label className="text-slate-500">Chiều rộng</label>
                  <input
                    type="number"
                    min={30}
                    max={450}
                    value={sigWidth}
                    onChange={(e) => setSigWidth(Number(e.target.value) || 120)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                  />
                </div>
                <div>
                  <label className="text-slate-500">Chiều cao</label>
                  <input
                    type="number"
                    min={20}
                    max={300}
                    value={sigHeight}
                    onChange={(e) => setSigHeight(Number(e.target.value) || 60)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                  />
                </div>
              </div>

              {errorMsg && (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="button"
                disabled={!pdfFile || !sigDataUrl || signing}
                onClick={handleSignPdf}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-[#c92824] disabled:opacity-50"
              >
                {signing ? <Loader2 className="h-4 w-4 animate-spin" /> : <PenTool className="h-4 w-4" />}
                <span>{signing ? "Đang đóng chữ ký lên PDF..." : "Ký tên & Xuất PDF"}</span>
              </button>

              {result && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Ký tên thành công!</span>
                  </div>
                  <a
                    href={pdfService.resolveDownloadUrl(result.download_url)}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Tải PDF đã ký ({result.output_filename})</span>
                  </a>
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SignPdfPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Đang tải công cụ Ký tên PDF...</div>}>
      <SignPdfInner />
    </Suspense>
  );
}
