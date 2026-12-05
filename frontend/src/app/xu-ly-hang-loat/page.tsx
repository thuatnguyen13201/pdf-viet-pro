"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Trash2,
  UploadCloud,
  XCircle,
} from "lucide-react";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { useSessionState } from "@/hooks/useGuestSession";
import { ApiClientError } from "@/services/apiClient";
import { authService } from "@/services/authService";
import {
  batchService,
  resolveBackendUrl,
  type BatchDetail,
  type BatchSummary,
} from "@/services/batchService";
import { toolService } from "@/services/toolService";
import type { ToolItem } from "@/types";

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending: { label: "Chờ bắt đầu", color: "bg-slate-100 text-slate-700" },
  queued: { label: "Trong hàng đợi", color: "bg-sky-100 text-sky-700" },
  processing: { label: "Đang xử lý", color: "bg-blue-100 text-blue-700" },
  completed: { label: "Hoàn thành", color: "bg-emerald-100 text-emerald-700" },
  partial_failed: { label: "Hoàn tất một phần", color: "bg-amber-100 text-amber-800" },
  failed: { label: "Thất bại", color: "bg-red-100 text-red-700" },
  cancelled: { label: "Đã hủy", color: "bg-slate-200 text-slate-700" },
  expired: { label: "Hết hạn", color: "bg-zinc-200 text-zinc-700" },
};

const MULTI_FILE_ONLY_SLUGS = new Set(["merge-pdf", "compare-pdf"]);

function formatBytes(bytes: number): string {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function BatchProcessingPage() {
  const { user } = useSessionState();
  const [tools, setTools] = useState<ToolItem[]>([]);
  const [selectedTool, setSelectedTool] = useState<string>("compress-medium");
  const [files, setFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  // Tùy chọn linh hoạt theo công cụ
  const [watermarkText, setWatermarkText] = useState("PDF VIỆT PRO");
  const [rotateAngle, setRotateAngle] = useState("90");
  const [ocrLang, setOcrLang] = useState("vie+eng");
  const [ocrDpi, setOcrDpi] = useState("250");
  const [pageRange, setPageRange] = useState("1");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeBatch, setActiveBatch] = useState<BatchDetail | null>(null);
  const [recentBatches, setRecentBatches] = useState<BatchSummary[]>([]);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const loadCatalogAndHistory = useCallback(async () => {
    try {
      if (!user && typeof window !== "undefined" && !localStorage.getItem("pdfviet_access_token")) {
        await authService.initGuestSession().catch(() => null);
      }
      const catalog = await toolService.getCatalog();
      const flat = catalog.categories.flatMap((c) => c.tools).filter(
        (t) => t.status === "active" && !MULTI_FILE_ONLY_SLUGS.has(t.slug)
      );
      setTools(flat);
      const history = await batchService.listBatches();
      setRecentBatches(history);
    } catch {
      // Lỗi tải ban đầu sẽ báo khi thao tác
    }
  }, [user]);

  useEffect(() => {
    loadCatalogAndHistory();
  }, [loadCatalogAndHistory]);

  // Polling tiến độ thực tế từ Backend/Celery khi batch đang chạy
  useEffect(() => {
    if (!activeBatch) return;
    const activeStates = new Set(["queued", "processing"]);
    if (!activeStates.has(activeBatch.status)) return;

    const timer = setInterval(async () => {
      try {
        const updated = await batchService.getBatch(activeBatch.id);
        setActiveBatch(updated);
        if (!activeStates.has(updated.status)) {
          const hist = await batchService.listBatches().catch(() => null);
          if (hist) setRecentBatches(hist);
        }
      } catch {
        // Bỏ qua lỗi mạng thoáng qua trong lúc poll
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [activeBatch]);

  const addFiles = (newFiles: FileList | File[]) => {
    const incoming = Array.from(newFiles);
    setFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}-${f.size}`));
      const merged = [...prev];
      for (const f of incoming) {
        if (!seen.has(`${f.name}-${f.size}`)) {
          merged.push(f);
          seen.add(`${f.name}-${f.size}`);
        }
      }
      return merged;
    });
    idempotencyKeyRef.current = null;
    setErrorMsg(null);
  };

  const buildOptions = useMemo(() => {
    const opts: Record<string, unknown> = {};
    if (selectedTool === "add-watermark") opts.text = watermarkText;
    if (selectedTool.startsWith("rotate-")) opts.angle = Number(rotateAngle) || 90;
    if (selectedTool.startsWith("ocr-")) {
      opts.lang = ocrLang;
      opts.dpi = Number(ocrDpi) || 250;
      opts.denoise = true;
    }
    if (selectedTool === "extract-pages" || selectedTool === "remove-pages") {
      opts.pages = pageRange;
    }
    return opts;
  }, [selectedTool, watermarkText, rotateAngle, ocrLang, ocrDpi, pageRange]);

  const handleCreateAndStart = async () => {
    if (files.length === 0) {
      setErrorMsg("Vui lòng chọn hoặc kéo thả ít nhất 1 tệp để xử lý hàng loạt.");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      if (!user && typeof window !== "undefined" && !localStorage.getItem("pdfviet_access_token")) {
        await authService.initGuestSession().catch(() => null);
      }
      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }
      const created = await batchService.createBatch(
        selectedTool,
        files,
        buildOptions,
        idempotencyKeyRef.current
      );
      const started = await batchService.startBatch(created.id);
      setActiveBatch(started);
      idempotencyKeyRef.current = null;
      const hist = await batchService.listBatches().catch(() => null);
      if (hist) setRecentBatches(hist);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Không thể khởi tạo xử lý hàng loạt. Vui lòng thử lại.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (!activeBatch) return;
    setErrorMsg(null);
    try {
      const updated = await batchService.cancelBatch(activeBatch.id);
      setActiveBatch(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể hủy tác vụ.");
    }
  };

  const handleRetry = async () => {
    if (!activeBatch) return;
    setErrorMsg(null);
    try {
      const updated = await batchService.retryBatch(activeBatch.id);
      setActiveBatch(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể thử lại tệp thất bại.");
    }
  };

  const handleDownloadZip = async () => {
    if (!activeBatch) return;
    setDownloadingZip(true);
    setErrorMsg(null);
    try {
      await batchService.downloadZip(activeBatch.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi tải gói ZIP.");
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleDeleteBatch = async (batchId: string) => {
    setErrorMsg(null);
    try {
      await batchService.deleteBatch(batchId);
      if (activeBatch?.id === batchId) {
        setActiveBatch(null);
      }
      setRecentBatches((prev) => prev.filter((b) => b.id !== batchId));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể xóa batch.");
    }
  };

  const stMeta = activeBatch
    ? STATUS_LABELS[activeBatch.status] || { label: activeBatch.status, color: "bg-slate-100 text-slate-700" }
    : null;

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-slate-900">
      <Header />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#1769D2]">
              <Layers className="h-3.5 w-3.5" />
              Celery Worker Đa Luồng & Hàng Đợi Redis
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              Xử lý hàng loạt nhiều tệp PDF
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Mỗi tệp được xử lý độc lập qua hàng đợi Celery: một tệp lỗi không làm gián đoạn các tệp còn lại.
            </p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Cột trái: Thiết lập batch */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
            <div className="mb-4">
              <label className="mb-1.5 block text-sm font-semibold text-slate-800">
                1. Chọn công cụ áp dụng cho toàn bộ tệp
              </label>
              <select
                value={selectedTool}
                onChange={(e) => setSelectedTool(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-[#1769D2] focus:outline-none"
              >
                {tools.length === 0 ? (
                  <option value="compress-medium">Nén PDF vừa</option>
                ) : (
                  tools.map((t) => (
                    <option key={t.slug} value={t.slug}>
                      {t.tool_number}. {t.name} ({t.slug})
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Tùy chọn theo từng loại công cụ */}
            <div className="mb-5 rounded-xl bg-slate-50 p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                2. Tùy chọn xử lý
              </p>
              {selectedTool === "add-watermark" && (
                <div>
                  <label className="block text-xs font-medium text-slate-700">Chữ đóng dấu (Watermark)</label>
                  <input
                    type="text"
                    value={watermarkText}
                    onChange={(e) => setWatermarkText(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              )}
              {selectedTool.startsWith("rotate-") && (
                <div>
                  <label className="block text-xs font-medium text-slate-700">Góc xoay</label>
                  <select
                    value={rotateAngle}
                    onChange={(e) => setRotateAngle(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  >
                    <option value="90">90 độ thuận chiều</option>
                    <option value="180">180 độ</option>
                    <option value="270">270 độ (90 độ ngược chiều)</option>
                  </select>
                </div>
              )}
              {selectedTool.startsWith("ocr-") && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Ngôn ngữ OCR</label>
                    <select
                      value={ocrLang}
                      onChange={(e) => setOcrLang(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    >
                      <option value="vie+eng">Tiếng Việt + Tiếng Anh</option>
                      <option value="vie">Chỉ Tiếng Việt</option>
                      <option value="eng">Chỉ Tiếng Anh</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Độ phân giải DPI</label>
                    <input
                      type="number"
                      min={150}
                      max={350}
                      value={ocrDpi}
                      onChange={(e) => setOcrDpi(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>
              )}
              {(selectedTool === "extract-pages" || selectedTool === "remove-pages") && (
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Danh sách trang (ví dụ: 1,3-5)
                  </label>
                  <input
                    type="text"
                    value={pageRange}
                    onChange={(e) => setPageRange(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              )}
              {!selectedTool.startsWith("ocr-") &&
                !selectedTool.startsWith("rotate-") &&
                selectedTool !== "add-watermark" &&
                selectedTool !== "extract-pages" &&
                selectedTool !== "remove-pages" && (
                  <p className="text-xs text-slate-600">
                    Công cụ này sử dụng cấu hình tối ưu tự động cho từng tệp trong hàng loạt.
                  </p>
                )}
            </div>

            {/* Khu vực kéo thả nhiều file */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
              }}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition ${
                isDragging
                  ? "border-[#1769D2] bg-blue-50/60"
                  : "border-slate-300 bg-slate-50/50 hover:border-[#1769D2]"
              }`}
            >
              <UploadCloud className="mb-2 h-9 w-9 text-[#1769D2]" />
              <p className="text-sm font-semibold text-slate-800">
                Kéo thả nhiều tệp PDF / ảnh / tài liệu vào đây
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Hỗ trợ tối đa 20 tệp mỗi batch • Quét virus ClamAV tự động từng tệp
              </p>
              <label className="mt-3 cursor-pointer rounded-xl bg-white px-4 py-2 text-xs font-semibold text-[#1769D2] shadow-sm ring-1 ring-slate-200 hover:bg-slate-50">
                Chọn nhiều tệp từ máy tính
                <input
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>

            {/* Danh sách file đã chọn */}
            {files.length > 0 && (
              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>Đã chọn {files.length} tệp</span>
                  <button
                    type="button"
                    onClick={() => setFiles([])}
                    className="text-red-600 hover:underline"
                  >
                    Xóa tất cả
                  </button>
                </div>
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {files.map((file, idx) => (
                    <div
                      key={`${file.name}-${idx}`}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <FileText className="h-4 w-4 shrink-0 text-[#1769D2]" />
                        <span className="truncate font-medium text-slate-800">{file.name}</span>
                        <span className="text-slate-400">({formatBytes(file.size)})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setFiles((prev) => prev.filter((_, itemIdx) => itemIdx !== idx))
                        }
                        className="ml-2 text-slate-400 hover:text-red-600"
                        title="Gỡ tệp"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {errorMsg}
              </div>
            )}

            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={submitting || files.length === 0}
                onClick={handleCreateAndStart}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1769D2] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1255AC] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                {submitting ? "Đang tải lên & đưa vào hàng đợi..." : "Bắt đầu xử lý hàng loạt"}
              </button>
            </div>
          </section>

          {/* Cột phải: Lịch sử Batch gần đây */}
          <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Batch gần đây</h2>
              <button
                type="button"
                onClick={loadCatalogAndHistory}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                title="Làm mới"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
            {recentBatches.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Chưa có batch nào trong phiên hiện tại.
              </p>
            ) : (
              <div className="space-y-2.5">
                {recentBatches.map((b) => {
                  const meta = STATUS_LABELS[b.status] || {
                    label: b.status,
                    color: "bg-slate-100 text-slate-700",
                  };
                  return (
                    <div
                      key={b.id}
                      className={`rounded-xl border p-3 transition ${
                        activeBatch?.id === b.id
                          ? "border-[#1769D2] bg-blue-50/40"
                          : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const d = await batchService.getBatch(b.id);
                              setActiveBatch(d);
                            } catch {
                              // Bỏ qua nếu đã xóa
                            }
                          }}
                          className="text-left"
                        >
                          <p className="text-xs font-bold text-slate-800">{b.tool_slug}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {b.completed_files}/{b.total_files} hoàn thành • {b.overall_progress_percent}%
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBatch(b.id)}
                          className="text-slate-400 hover:text-red-600"
                          title="Xóa batch"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <span
                        className={`mt-2 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${meta.color}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        </div>

        {/* Khu vực theo dõi tiến độ thực tế của Batch đang mở */}
        {activeBatch && stMeta && (
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-lg font-bold text-slate-900">
                    Tiến độ Batch ({activeBatch.tool_slug})
                  </h2>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${stMeta.color}`}>
                    {stMeta.label}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Thành công: <strong className="text-emerald-700">{activeBatch.completed_files}</strong> /{" "}
                  {activeBatch.total_files} • Thất bại:{" "}
                  <strong className="text-red-600">{activeBatch.failed_files}</strong> • Đã hủy:{" "}
                  <strong>{activeBatch.cancelled_files}</strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(activeBatch.status === "queued" || activeBatch.status === "processing") && (
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    <XCircle className="h-4 w-4" />
                    Hủy tác vụ
                  </button>
                )}

                {activeBatch.failed_files > 0 && (
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Thử lại file thất bại
                  </button>
                )}

                {activeBatch.completed_files > 0 && (
                  <button
                    type="button"
                    disabled={downloadingZip}
                    onClick={handleDownloadZip}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {downloadingZip ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Archive className="h-4 w-4" />
                    )}
                    Tải tất cả kết quả (ZIP)
                  </button>
                )}
              </div>
            </div>

            {/* Thanh tiến độ tổng thực tế */}
            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Tiến độ thực tế từ Worker</span>
                <span>{activeBatch.overall_progress_percent}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-[#1769D2] transition-all duration-300"
                  style={{ width: `${activeBatch.overall_progress_percent}%` }}
                />
              </div>
            </div>

            {/* Bảng trạng thái từng tệp */}
            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Tệp nguồn</th>
                    <th className="py-2 pr-3 font-semibold">Trạng thái</th>
                    <th className="py-2 pr-3 font-semibold">Tiến độ</th>
                    <th className="py-2 pr-3 font-semibold">Chi tiết / Lỗi</th>
                    <th className="py-2 text-right font-semibold">Kết quả</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeBatch.items.map((item) => {
                    const itemMeta = STATUS_LABELS[item.status] || {
                      label: item.status,
                      color: "bg-slate-100 text-slate-700",
                    };
                    return (
                      <tr key={item.job_id}>
                        <td className="py-3 pr-3">
                          <div className="font-medium text-slate-800">{item.source_filename}</div>
                          <div className="text-[11px] text-slate-400">
                            {formatBytes(item.input_size_bytes)}
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${itemMeta.color}`}
                          >
                            {item.status === "completed" && <CheckCircle2 className="h-3 w-3" />}
                            {item.status === "processing" && <Loader2 className="h-3 w-3 animate-spin" />}
                            {item.status === "queued" && <Clock className="h-3 w-3" />}
                            {item.status === "failed" && <XCircle className="h-3 w-3" />}
                            {itemMeta.label}
                          </span>
                        </td>
                        <td className="py-3 pr-3 font-medium text-slate-700">
                          {item.progress_percent}%
                        </td>
                        <td className="py-3 pr-3 text-slate-600">
                          {item.error_message ? (
                            <span className="text-red-600">{item.error_message}</span>
                          ) : item.output_filename ? (
                            <span className="text-slate-600">
                              {item.output_filename} ({formatBytes(item.output_size_bytes || 0)})
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-3 text-right">
                          {item.download_url ? (
                            <a
                              href={resolveBackendUrl(item.download_url)}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-1.5 font-semibold text-[#1769D2] hover:bg-blue-100"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Tải về
                            </a>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
}
