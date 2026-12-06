"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Download,
  FileText,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Scissors,
  SlidersHorizontal,
  Trash2,
  UploadCloud,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { ApiClientError } from "@/services/apiClient";
import { pdfService } from "@/services/pdfService";
import type { PdfPreviewInfo, PdfSplitResult } from "@/types";

type SplitMode = "ranges" | "each_page" | "custom" | "fixed_group";

interface PageRangeItem {
  id: string;
  from_page: number;
  to_page: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parsePageSet(spec: string, totalPages: number): { pages: Set<number>; error: string | null } {
  const result = new Set<number>();
  const trimmed = spec.trim();
  if (!trimmed) return { pages: result, error: null };

  const tokens = trimmed.split(",").map((t) => t.trim()).filter(Boolean);
  for (const tok of tokens) {
    if (tok.includes("-")) {
      const parts = tok.split("-").map((x) => x.trim());
      if (parts.length !== 2 || !/^\d+$/.test(parts[0]) || !/^\d+$/.test(parts[1])) {
        return { pages: result, error: `Khoảng trang '${tok}' không đúng định dạng (vd: 2-4).` };
      }
      const a = Number(parts[0]);
      const b = Number(parts[1]);
      if (a < 1 || b > totalPages || a > b) {
        return { pages: result, error: `Khoảng '${tok}' vượt ngoài 1–${totalPages}.` };
      }
      for (let p = a; p <= b; p++) result.add(p);
    } else if (/^\d+$/.test(tok)) {
      const n = Number(tok);
      if (n < 1 || n > totalPages) {
        return { pages: result, error: `Trang ${n} vượt ngoài 1–${totalPages}.` };
      }
      result.add(n);
    } else {
      return { pages: result, error: `Số trang '${tok}' không hợp lệ.` };
    }
  }
  return { pages: result, error: null };
}

export function SplitPdfWorkspace() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [previewInfo, setPreviewInfo] = useState<PdfPreviewInfo | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);
  const [visibleThumbLimit, setVisibleThumbLimit] = useState(36);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);

  // Giữ nguyên cấu hình khi chuyển tab chế độ tách
  const [mode, setMode] = useState<SplitMode>("ranges");
  const [ranges, setRanges] = useState<PageRangeItem[]>([{ id: "r1", from_page: 1, to_page: 1 }]);
  const [excludePages, setExcludePages] = useState("");
  const [customRange, setCustomRange] = useState("1-3, 5");
  const [pagesPerFile, setPagesPerFile] = useState(5);
  const [outputPrefix, setOutputPrefix] = useState("");
  const [compressOutput, setCompressOutput] = useState(true);

  const [splitting, setSplitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [splitResult, setSplitResult] = useState<PdfSplitResult | null>(null);

  const loadPdfFile = useCallback(async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setErrorMsg("Vui lòng chọn đúng tệp định dạng PDF (.pdf).");
      return;
    }
    setErrorMsg(null);
    setUploading(true);
    setSplitResult(null);
    try {
      const info = await pdfService.previewPdfInfo(file);
      setPreviewInfo(info);
      setVisibleThumbLimit(36);
      setZoomScale(1);
      const mid = Math.max(1, Math.floor(info.page_count / 2));
      setRanges(
        info.page_count > 1
          ? [
              { id: "r1", from_page: 1, to_page: mid },
              { id: "r2", from_page: mid + 1, to_page: info.page_count },
            ]
          : [{ id: "r1", from_page: 1, to_page: 1 }]
      );
      setCustomRange(info.page_count >= 3 ? `1-2, ${info.page_count}` : "1");
      setPagesPerFile(Math.min(5, Math.max(1, info.page_count)));
      setExcludePages("");
      setOutputPrefix(info.filename.replace(/\.pdf$/i, ""));
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Không thể đọc tệp PDF này. Vui lòng kiểm tra mật khẩu hoặc tính toàn vẹn của tệp."
      );
    } finally {
      setUploading(false);
      setConfirmReplaceOpen(false);
    }
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void loadPdfFile(file);
    }
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void loadPdfFile(file);
    }
  };

  const handleRemoveFile = () => {
    setPreviewInfo(null);
    setSplitResult(null);
    setErrorMsg(null);
    setConfirmReplaceOpen(false);
  };

  const handleAddRange = () => {
    if (!previewInfo) return;
    const last = ranges[ranges.length - 1];
    const nextStart = Math.min(previewInfo.page_count, (last?.to_page ?? 0) + 1);
    setRanges((prev) => [
      ...prev,
      {
        id: `r_${Date.now()}_${prev.length}`,
        from_page: nextStart,
        to_page: previewInfo.page_count,
      },
    ]);
  };

  const handleUpdateRange = (id: string, field: "from_page" | "to_page", val: number) => {
    setRanges((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: Number.isFinite(val) ? val : 1 } : item))
    );
  };

  const handleRemoveRange = (id: string) => {
    setRanges((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const toggleExcludePage = (pageNum: number) => {
    if (mode !== "each_page" || !previewInfo) return;
    const parsed = parsePageSet(excludePages, previewInfo.page_count);
    const set = new Set(parsed.pages);
    if (set.has(pageNum)) {
      set.delete(pageNum);
    } else {
      set.add(pageNum);
    }
    const sorted = Array.from(set).sort((a, b) => a - b);
    setExcludePages(sorted.join(", "));
  };

  // Validate cấu hình & tính số file đầu ra dự kiến
  const validationState = useMemo(() => {
    if (!previewInfo) {
      return { valid: false, error: null as string | null, expectedFiles: 0, highlightedPages: new Set<number>() };
    }
    const total = previewInfo.page_count;
    const highlighted = new Set<number>();

    if (mode === "ranges") {
      if (ranges.length === 0) {
        return { valid: false, error: "Cần ít nhất 1 khoảng trang.", expectedFiles: 0, highlightedPages: highlighted };
      }
      for (let i = 0; i < ranges.length; i++) {
        const r = ranges[i];
        if (!Number.isInteger(r.from_page) || !Number.isInteger(r.to_page)) {
          return { valid: false, error: `Khoảng #${i + 1} phải là số nguyên.`, expectedFiles: 0, highlightedPages: highlighted };
        }
        if (r.from_page < 1 || r.to_page > total || r.from_page > r.to_page) {
          return {
            valid: false,
            error: `Khoảng #${i + 1} (${r.from_page}–${r.to_page}) nằm ngoài 1–${total}.`,
            expectedFiles: 0,
            highlightedPages: highlighted,
          };
        }
        for (let p = r.from_page; p <= r.to_page; p++) highlighted.add(p);
      }
      return { valid: true, error: null, expectedFiles: ranges.length, highlightedPages: highlighted };
    }

    if (mode === "each_page") {
      const parsed = parsePageSet(excludePages, total);
      if (parsed.error) {
        return { valid: false, error: parsed.error, expectedFiles: 0, highlightedPages: highlighted };
      }
      const remaining = total - parsed.pages.size;
      if (remaining <= 0) {
        return {
          valid: false,
          error: "Không thể loại trừ toàn bộ số trang.",
          expectedFiles: 0,
          highlightedPages: highlighted,
        };
      }
      for (let p = 1; p <= total; p++) {
        if (!parsed.pages.has(p)) highlighted.add(p);
      }
      return { valid: true, error: null, expectedFiles: remaining, highlightedPages: highlighted };
    }

    if (mode === "custom") {
      const segs = customRange.split(",").map((s) => s.trim()).filter(Boolean);
      if (segs.length === 0) {
        return { valid: false, error: "Nhập ít nhất 1 khoảng trang (vd: 1-3, 5).", expectedFiles: 0, highlightedPages: highlighted };
      }
      for (const seg of segs) {
        const parsed = parsePageSet(seg, total);
        if (parsed.error) {
          return { valid: false, error: parsed.error, expectedFiles: 0, highlightedPages: highlighted };
        }
        parsed.pages.forEach((p) => highlighted.add(p));
      }
      return { valid: true, error: null, expectedFiles: segs.length, highlightedPages: highlighted };
    }

    // fixed_group
    if (!Number.isInteger(pagesPerFile) || pagesPerFile < 1 || pagesPerFile > total) {
      return {
        valid: false,
        error: `Số trang mỗi tệp phải từ 1 đến ${total}.`,
        expectedFiles: 0,
        highlightedPages: highlighted,
      };
    }
    for (let p = 1; p <= total; p++) highlighted.add(p);
    return {
      valid: true,
      error: null,
      expectedFiles: Math.ceil(total / pagesPerFile),
      highlightedPages: highlighted,
    };
  }, [previewInfo, mode, ranges, excludePages, customRange, pagesPerFile]);

  const handleSplitSubmit = async () => {
    if (!previewInfo || !validationState.valid) return;
    setErrorMsg(null);
    setSplitting(true);
    try {
      const res = await pdfService.splitPdfAdvanced({
        mode,
        ranges: ranges.map((r) => ({ from_page: r.from_page, to_page: r.to_page })),
        excludePages,
        customRange,
        pagesPerFile,
        outputPrefix: outputPrefix.trim() || undefined,
        compress: compressOutput,
        fileId: previewInfo.file_id,
        previewToken: previewInfo.preview_token,
      });
      setSplitResult(res);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : "Tách PDF thất bại. Vui lòng thử lại."
      );
    } finally {
      setSplitting(false);
    }
  };

  // ==================== A. GIAO DIỆN TRƯỚC KHI TẢI FILE ====================
  if (!previewInfo) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            TÁCH PDF
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm text-slate-600 sm:text-base">
            Tách tài liệu PDF thành nhiều file riêng biệt nhanh chóng và dễ dàng. Hỗ trợ tách theo
            khoảng trang, từng trang hoặc chia đều theo nhóm trang.
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={handleFileChange}
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={`mt-10 rounded-3xl border-2 border-dashed p-10 text-center transition sm:p-16 ${
            dragOver
              ? "border-[#1769D2] bg-blue-50/70 shadow-lg"
              : "border-slate-300 bg-white shadow-sm hover:border-[#1769D2]/60"
          }`}
        >
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl bg-red-50 text-red-600 shadow-inner">
            {uploading ? (
              <Loader2 className="h-10 w-10 animate-spin text-[#1769D2]" />
            ) : (
              <FileText className="h-10 w-10" />
            )}
          </div>

          <h2 className="mt-5 text-lg font-bold text-slate-900">
            {uploading ? "Đang tải và phân tích trang PDF..." : "Kéo thả tệp PDF vào đây"}
          </h2>
          <p className="mt-1.5 text-xs text-slate-500">
            Tệp được giữ nguyên bản gốc trên máy chủ và tự động dọn dẹp sau 24 giờ.
          </p>

          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="mt-6 inline-flex items-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-md transition hover:bg-[#c92824] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <UploadCloud className="h-5 w-5" />
            <span>Chọn tệp PDF</span>
          </button>

          {errorMsg && (
            <div className="mx-auto mt-6 flex max-w-lg items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== C. MÀN HÌNH KẾT QUẢ SAU KHI TÁCH ====================
  if (splitResult) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h1 className="mt-4 text-2xl font-bold text-slate-900">Tách PDF thành công!</h1>
            <p className="mt-1 text-sm text-slate-600">{splitResult.message}</p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {splitResult.zip_download_url && (
                <a
                  href={pdfService.resolveDownloadUrl(splitResult.zip_download_url)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1769D2] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#1256ae]"
                >
                  <Archive className="h-4 w-4" />
                  <span>
                    Tải tất cả (ZIP · {splitResult.zip_size_bytes ? formatBytes(splitResult.zip_size_bytes) : ""})
                  </span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setSplitResult(null)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span>Tách lại tệp này</span>
              </button>
              <button
                type="button"
                onClick={handleRemoveFile}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Thực hiện tác vụ mới</span>
              </button>
            </div>
          </div>

          <div className="mt-8 border-t border-slate-100 pt-6">
            <h2 className="text-sm font-bold text-slate-900">
              Danh sách tệp PDF đầu ra ({splitResult.output_files.length} tệp)
            </h2>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {splitResult.output_files.map((item) => (
                <div
                  key={item.file_id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800">{item.filename}</p>
                    <p className="text-xs text-slate-500">
                      {item.page_label} · {item.page_count} trang · {formatBytes(item.size_bytes)}
                    </p>
                  </div>
                  <a
                    href={pdfService.resolveDownloadUrl(item.download_url)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-[#1769D2] shadow-sm ring-1 ring-slate-200 hover:bg-blue-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Tải</span>
                  </a>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== B. KHÔNG GIAN LÀM VIỆC SAU KHI TẢI FILE ====================
  const pageNumbers = Array.from({ length: Math.min(previewInfo.page_count, visibleThumbLimit) }, (_, i) => i + 1);
  const thumbMinWidth = Math.round(130 * zoomScale);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Top info bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
            <FileText className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold text-slate-900">{previewInfo.filename}</h1>
            <p className="text-xs text-slate-500">
              {previewInfo.page_count} trang · {formatBytes(previewInfo.size_bytes)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 px-1.5 py-1">
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-white"
              title="Thu nhỏ"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="min-w-[48px] text-center text-xs font-semibold text-slate-700">
              {Math.round(zoomScale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-white"
              title="Phóng to"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setConfirmReplaceOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Thay file</span>
          </button>

          <button
            type="button"
            onClick={handleRemoveFile}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Xóa file</span>
          </button>
        </div>
      </div>

      {/* Hộp xác nhận thay file */}
      {confirmReplaceOpen && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <span>Thay bằng tệp PDF mới sẽ đặt lại các khoảng trang đang cấu hình. Bạn chắc chắn muốn thay?</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmReplaceOpen(false)}
              className="rounded-lg border border-amber-300 bg-white px-3 py-1 font-semibold"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700"
            >
              Chọn file mới
            </button>
          </div>
        </div>
      )}

      {/* 2-Column Workbench */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Cột trái: Lưới trang PDF xem trước */}
        <div className="rounded-2xl border border-slate-200 bg-slate-100/70 p-4 lg:col-span-8">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              {mode === "each_page"
                ? "Bấm trực tiếp vào trang để loại trừ hoặc đưa vào lại"
                : "Xem trước trực quan từng trang PDF gốc"}
            </span>
            <span className="text-xs text-slate-500">
              Đã chọn tách {validationState.highlightedPages.size}/{previewInfo.page_count} trang
            </span>
          </div>

          <div
            className="grid gap-3"
            style={{
              gridTemplateColumns: `repeat(auto-fill, minmax(${thumbMinWidth}px, 1fr))`,
            }}
          >
            {pageNumbers.map((pageNum) => {
              const isIncluded = validationState.highlightedPages.has(pageNum);
              const imgUrl = pdfService.resolveDownloadUrl(
                `/api/v1/pdf/preview/${previewInfo.file_id}/page/${pageNum}?token=${encodeURIComponent(
                  previewInfo.preview_token
                )}`
              );
              return (
                <div
                  key={pageNum}
                  onClick={() => toggleExcludePage(pageNum)}
                  className={`group relative overflow-hidden rounded-xl border bg-white p-2 shadow-sm transition ${
                    mode === "each_page" ? "cursor-pointer" : ""
                  } ${
                    isIncluded
                      ? "border-[#1769D2]/60 ring-1 ring-[#1769D2]/20"
                      : "border-slate-200 opacity-50 grayscale"
                  }`}
                >
                  <div className="aspect-[3/4] w-full overflow-hidden rounded-lg bg-slate-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imgUrl}
                      alt={`Trang ${pageNum}`}
                      loading="lazy"
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between px-1">
                    <span className="text-[11px] font-bold text-slate-700">Trang {pageNum}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        isIncluded ? "bg-blue-50 text-[#1769D2]" : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {isIncluded ? "Lấy" : "Bỏ"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {previewInfo.page_count > visibleThumbLimit && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => setVisibleThumbLimit((v) => v + 36)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hiển thị thêm trang ({visibleThumbLimit}/{previewInfo.page_count})
              </button>
            </div>
          )}
        </div>

        {/* Cột phải: Bảng điều khiển tách PDF */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-4">
          <h2 className="text-base font-bold text-slate-900">Tùy chọn Tách PDF</h2>

          {/* 4 Tab chế độ */}
          <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
            {(
              [
                { id: "ranges", label: "Khoảng trang" },
                { id: "each_page", label: "Từng trang" },
                { id: "custom", label: "Tùy chỉnh" },
                { id: "fixed_group", label: "Nhóm trang" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setErrorMsg(null);
                }}
                className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                  mode === tab.id
                    ? "bg-white text-[#1769D2] shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Nội dung theo từng mode */}
          <div className="mt-5 flex-1 space-y-4">
            {mode === "ranges" && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600">
                  Mỗi khoảng trang sẽ được xuất thành một tệp PDF độc lập.
                </p>
                <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {ranges.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5"
                    >
                      <span className="text-xs font-bold text-slate-500">#{idx + 1}</span>
                      <div className="flex flex-1 items-center gap-1.5">
                        <label className="text-[11px] text-slate-500">Từ</label>
                        <input
                          type="number"
                          min={1}
                          max={previewInfo.page_count}
                          value={item.from_page}
                          onChange={(e) =>
                            handleUpdateRange(item.id, "from_page", Number(e.target.value))
                          }
                          className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                        />
                        <label className="text-[11px] text-slate-500">đến</label>
                        <input
                          type="number"
                          min={1}
                          max={previewInfo.page_count}
                          value={item.to_page}
                          onChange={(e) =>
                            handleUpdateRange(item.id, "to_page", Number(e.target.value))
                          }
                          className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                        />
                      </div>
                      {ranges.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveRange(item.id)}
                          className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          title="Xóa khoảng"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleAddRange}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#1769D2]/50 bg-blue-50/40 px-3 py-2 text-xs font-semibold text-[#1769D2] hover:bg-blue-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm khoảng trang</span>
                </button>
              </div>
            )}

            {mode === "each_page" && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600">
                  Xuất mỗi trang PDF thành một file riêng biệt. Bạn có thể bấm lên trang ở bên trái
                  hoặc nhập danh sách trang cần bỏ qua.
                </p>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Loại trừ trang (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={excludePages}
                    onChange={(e) => setExcludePages(e.target.value)}
                    placeholder="Ví dụ: 2, 5-7"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-[#1769D2] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode === "custom" && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600">
                  Nhập các phần cách nhau bởi dấu phẩy (<code>,</code>). Mỗi phần sẽ tạo ra 1 file PDF.
                </p>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Khoảng tùy chỉnh
                  </label>
                  <input
                    type="text"
                    value={customRange}
                    onChange={(e) => setCustomRange(e.target.value)}
                    placeholder="Ví dụ: 1-3, 5, 7-9"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-[#1769D2] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode === "fixed_group" && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600">
                  Chia đều tài liệu thành nhiều file nhỏ, mỗi file chứa N trang liên tiếp.
                </p>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Số trang mỗi file
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={previewInfo.page_count}
                    value={pagesPerFile}
                    onChange={(e) => setPagesPerFile(Number(e.target.value) || 1)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold focus:border-[#1769D2] focus:outline-none"
                  />
                </div>
                <div className="flex gap-2">
                  {[2, 5, 10].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={preset > previewInfo.page_count}
                      onClick={() => setPagesPerFile(preset)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                    >
                      {preset} trang/file
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Bảng tóm tắt cấu hình */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Tổng số trang:</span>
                <span className="font-bold text-slate-900">{previewInfo.page_count} trang</span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-slate-600">
                <span>Số file đầu ra dự kiến:</span>
                <span className="inline-flex items-center gap-1 font-bold text-[#1769D2]">
                  <Layers className="h-3.5 w-3.5" />
                  {validationState.expectedFiles} file PDF
                </span>
              </div>
            </div>

            {/* Đặt tên & nén nhẹ */}
            <div className="space-y-2.5 border-t border-slate-100 pt-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Tiền tố tên file đầu ra
                </label>
                <input
                  type="text"
                  value={outputPrefix}
                  onChange={(e) => setOutputPrefix(e.target.value)}
                  placeholder="vd: hop-dong-da-tach"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-[#1769D2] focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={compressOutput}
                  onChange={(e) => setCompressOutput(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#1769D2]"
                />
                <span>Tối ưu dung lượng PDF đầu ra</span>
              </label>
            </div>

            {(validationState.error || errorMsg) && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg || validationState.error}</span>
              </div>
            )}
          </div>

          {/* Nút TÁCH PDF chính */}
          <button
            type="button"
            disabled={!validationState.valid || splitting}
            onClick={handleSplitSubmit}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#E5322D] px-6 py-4 text-base font-extrabold text-white shadow-md transition hover:bg-[#c92824] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {splitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Đang tách PDF...</span>
              </>
            ) : (
              <>
                <Scissors className="h-5 w-5" />
                <span>TÁCH PDF</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
