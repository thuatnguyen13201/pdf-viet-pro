"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileUp,
  History,
  Loader2,
  Play,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ApiClientError } from "@/services/apiClient";
import { pdfService } from "@/services/pdfService";
import { toolService } from "@/services/toolService";
import type { HistoryItem, PdfProcessResult, ToolItem } from "@/types";

const MULTI_FILE_TOOLS = new Set(["merge-pdf", "jpg-to-pdf", "png-to-pdf", "add-image-pdf"]);

export function PdfToolWorkspace() {
  const searchParams = useSearchParams();
  const requestedTool = searchParams.get("tool") || "merge-pdf";

  const [tools, setTools] = useState<ToolItem[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>(requestedTool);
  const [files, setFiles] = useState<File[]>([]);
  const [loadingTools, setLoadingTools] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<PdfProcessResult | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  // Tham số công cụ thực tế
  const [pageRange, setPageRange] = useState("1");
  const [pageOrder, setPageOrder] = useState("1");
  const [pagesPerFile, setPagesPerFile] = useState("1");
  const [angle, setAngle] = useState("90");
  const [textInput, setTextInput] = useState("");
  const [keyword, setKeyword] = useState("");
  const [password, setPassword] = useState("");
  const [dpi, setDpi] = useState("250");
  const [ocrLang, setOcrLang] = useState("vie");
  const [marginPt, setMarginPt] = useState("24");
  const [position, setPosition] = useState("bottom");
  const [pptxMode, setPptxMode] = useState<"image" | "text">("image");
  const [htmlUrl, setHtmlUrl] = useState("");

  useEffect(() => {
    setSelectedSlug(requestedTool);
    setDpi(requestedTool.startsWith("ocr-") ? "250" : "150");
    setResult(null);
    setErrorMsg(null);
  }, [requestedTool]);

  const loadHistory = async () => {
    try {
      const items = await pdfService.getHistory();
      setHistory(items);
    } catch {
      // Lịch sử trống khi chưa có session
    }
  };

  useEffect(() => {
    toolService
      .getCatalog()
      .then((catalog) => {
        const activePdfTools = catalog.categories
          .filter((c) => c.slug !== "ai-pdf")
          .flatMap((c) => c.tools)
          .filter((t) => t.status === "active");
        setTools(activePdfTools);
        if (
          activePdfTools.length > 0 &&
          !activePdfTools.some((t) => t.slug === requestedTool)
        ) {
          setSelectedSlug(activePdfTools[0].slug);
        }
      })
      .catch(() => {
        setErrorMsg("Không tải được danh sách công cụ từ Backend.");
      })
      .finally(() => setLoadingTools(false));

    loadHistory();
  }, [requestedTool]);

  const activeTool = useMemo(
    () => tools.find((t) => t.slug === selectedSlug) || null,
    [tools, selectedSlug]
  );

  const acceptAttr = useMemo(() => {
    if (selectedSlug === "word-to-pdf") return ".doc,.docx,.odt,.rtf";
    if (selectedSlug === "excel-to-pdf") return ".xls,.xlsx,.ods,.csv";
    if (selectedSlug === "powerpoint-to-pdf") return ".ppt,.pptx,.odp";
    if (selectedSlug === "html-to-pdf") return ".html,.htm,text/html";
    if (selectedSlug === "epub-to-pdf") return ".epub,application/epub+zip";
    if (selectedSlug === "jpg-to-pdf") return ".jpg,.jpeg,image/jpeg";
    if (selectedSlug === "png-to-pdf") return ".png,image/png";
    if (selectedSlug === "txt-to-pdf") return ".txt,text/plain";
    if (selectedSlug === "add-image-pdf") return ".pdf,.jpg,.jpeg,.png";
    if (selectedSlug === "ocr-image") return ".jpg,.jpeg,.png,image/jpeg,image/png";
    if (["ocr-to-word", "ocr-searchable-pdf"].includes(selectedSlug))
      return ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
    return ".pdf,application/pdf";
  }, [selectedSlug]);

  const buildOptions = (): Record<string, unknown> => {
    switch (selectedSlug) {
      case "split-page-range":
      case "extract-pages":
      case "delete-page-pdf":
        return { page_range: pageRange };
      case "reorder-page-pdf":
      case "batch-reorder-pages":
        return { page_order: pageOrder };
      case "split-multi-files":
        return { pages_per_file: Number(pagesPerFile) || 1 };
      case "rotate-page-pdf":
      case "batch-rotate-pages":
        return { angle: Number(angle) || 90, page_range: pageRange.trim() };
      case "add-text-pdf":
      case "annotate-pdf":
        return { text: textInput, page_range: pageRange || "1" };
      case "add-image-pdf":
        return { page_range: pageRange || "1" };
      case "watermark-pdf":
        return { text: textInput || "PDF VIỆT PRO" };
      case "highlight-pdf":
      case "redact-pdf":
        return { keyword };
      case "protect-pdf":
      case "unlock-pdf":
        return { password };
      case "pdf-to-jpg":
      case "pdf-to-png":
      case "compress-images-pdf":
        return { dpi: Number(dpi) || 150 };
      case "ocr-scanned-pdf":
      case "ocr-image":
      case "ocr-to-word":
      case "ocr-searchable-pdf":
        return { dpi: Number(dpi) || 250, lang: ocrLang, denoise: true };
      case "crop-page-pdf":
        return { margin_pt: Number(marginPt) || 24 };
      case "page-numbers-pdf":
        return { position };
      case "pdf-to-powerpoint":
        return { mode: pptxMode };
      case "html-to-pdf":
        return htmlUrl.trim() ? { url: htmlUrl.trim() } : {};
      default:
        return {};
    }
  };

  const handleFilePick = (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    setErrorMsg(null);
    const picked = Array.from(incoming);
    if (MULTI_FILE_TOOLS.has(selectedSlug)) {
      setFiles((prev) => [...prev, ...picked]);
    } else {
      setFiles([picked[0]]);
    }
  };

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResult(null);

    const uploadFiles =
      selectedSlug === "html-to-pdf" && htmlUrl.trim() && files.length === 0
        ? [new File(["<!-- html-url -->"], "trang-web.html", { type: "text/html" })]
        : files;

    if (uploadFiles.length === 0) {
      setErrorMsg("Vui lòng chọn ít nhất một tệp đầu vào.");
      return;
    }

    setProcessing(true);
    try {
      const res = await pdfService.processTool({
        toolSlug: selectedSlug,
        files: uploadFiles,
        options: buildOptions(),
      });
      setResult(res);
      await loadHistory();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Không thể xử lý tệp. Vui lòng kiểm tra dữ liệu đầu vào và thử lại."
      );
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Cột trái: Chọn công cụ & Tham số */}
      <Card className="lg:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">Xử lý PDF trực tiếp</h2>
          <Badge tone="success">Backend thực tế</Badge>
        </div>

        <form onSubmit={handleRun} className="mt-4 space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700">
              1. Chọn công cụ PDF
            </label>
            {loadingTools ? (
              <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tải công cụ...
              </div>
            ) : (
              <select
                value={selectedSlug}
                onChange={(e) => {
                  setSelectedSlug(e.target.value);
                  setFiles([]);
                  setResult(null);
                  setErrorMsg(null);
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-[#1769D2] focus:outline-none"
              >
                {tools.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    #{t.tool_number} — {t.name} ({t.category_name})
                  </option>
                ))}
              </select>
            )}
            {activeTool && (
              <p className="mt-1.5 text-xs text-slate-500">{activeTool.description}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700">
              2. Chọn tệp đầu vào{" "}
              {selectedSlug === "add-image-pdf"
                ? "(Chọn tệp PDF trước, rồi chọn ảnh JPG/PNG thứ hai)"
                : MULTI_FILE_TOOLS.has(selectedSlug)
                  ? "(Có thể chọn nhiều tệp)"
                  : "(1 tệp)"}
            </label>
            <input
              type="file"
              accept={acceptAttr}
              multiple={MULTI_FILE_TOOLS.has(selectedSlug)}
              onChange={(e) => handleFilePick(e.target.files)}
              className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-[#1769D2] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-[#1255AC]"
            />

            {files.length > 0 && (
              <ul className="mt-2.5 space-y-1.5">
                {files.map((f, idx) => (
                  <li
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  >
                    <span className="truncate font-medium text-slate-700">
                      {idx + 1}. {f.name} ({(f.size / 1024).toFixed(1)} KB)
                    </span>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded p-1 text-slate-400 hover:text-[#DC2626]"
                      aria-label="Xóa tệp"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Tùy chọn theo công cụ */}
          {["split-page-range", "extract-pages", "delete-page-pdf", "add-text-pdf", "add-image-pdf", "annotate-pdf"].includes(
            selectedSlug
          ) && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Khoảng trang (ví dụ: 1 hoặc 1-3, 5)
              </label>
              <input
                type="text"
                value={pageRange}
                onChange={(e) => setPageRange(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          )}

          {["rotate-page-pdf", "batch-rotate-pages"].includes(selectedSlug) && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Góc xoay</label>
                <select
                  value={angle}
                  onChange={(e) => setAngle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="90">90 độ</option>
                  <option value="180">180 độ</option>
                  <option value="270">270 độ</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Trang (trống = tất cả)
                </label>
                <input
                  type="text"
                  value={pageRange}
                  onChange={(e) => setPageRange(e.target.value)}
                  placeholder="Tất cả hoặc 1-2"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          {["reorder-page-pdf", "batch-reorder-pages"].includes(selectedSlug) && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Thứ tự trang mới (ví dụ: 2, 1, 3)
              </label>
              <input
                type="text"
                value={pageOrder}
                onChange={(e) => setPageOrder(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          )}

          {selectedSlug === "split-multi-files" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Số trang mỗi tệp con
              </label>
              <input
                type="number"
                min={1}
                value={pagesPerFile}
                onChange={(e) => setPagesPerFile(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          )}

          {["add-text-pdf", "annotate-pdf", "watermark-pdf"].includes(selectedSlug) && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {selectedSlug === "watermark-pdf" ? "Nội dung Watermark" : "Nội dung văn bản"}
              </label>
              <textarea
                rows={2}
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Nhập chữ tiếng Việt có dấu..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          )}

          {["highlight-pdf", "redact-pdf"].includes(selectedSlug) && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {selectedSlug === "redact-pdf"
                  ? "Từ khóa nhạy cảm cần xóa vĩnh viễn khỏi PDF"
                  : "Từ khóa cần tô sáng"}
              </label>
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Nhập chính xác cụm từ trong PDF..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          )}

          {["protect-pdf", "unlock-pdf"].includes(selectedSlug) && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Mật khẩu PDF
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tối thiểu 4 ký tự"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          )}

          {["pdf-to-jpg", "pdf-to-png", "compress-images-pdf", "ocr-scanned-pdf", "ocr-image", "ocr-to-word", "ocr-searchable-pdf"].includes(selectedSlug) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {selectedSlug.startsWith("ocr-")
                    ? "Độ phân giải DPI (120–350, khuyên dùng 250)"
                    : "Độ phân giải DPI (72–300)"}
                </label>
                <input
                  type="number"
                  min={72}
                  max={350}
                  value={dpi}
                  onChange={(e) => setDpi(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              {selectedSlug.startsWith("ocr-") && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Ngôn ngữ nhận dạng
                  </label>
                  <select
                    value={ocrLang}
                    onChange={(e) => setOcrLang(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="vie">Tiếng Việt chuẩn (vie — giữ dấu tốt nhất)</option>
                    <option value="vie+eng">Song ngữ Việt + Anh (vie+eng)</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {selectedSlug === "pdf-to-powerpoint" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Chế độ chuyển đổi PDF sang PowerPoint
              </label>
              <select
                value={pptxMode}
                onChange={(e) => setPptxMode(e.target.value as "image" | "text")}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="image">Mỗi trang PDF thành 1 slide ảnh (giữ nguyên bố cục)</option>
                <option value="text">Trích xuất văn bản có thể chỉnh sửa trên slide</option>
              </select>
            </div>
          )}

          {selectedSlug === "html-to-pdf" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Hoặc nhập URL công khai (tùy chọn, bỏ trống nếu tải tệp .html)
              </label>
              <input
                type="url"
                value={htmlUrl}
                onChange={(e) => setHtmlUrl(e.target.value)}
                placeholder="https://example.com"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          )}

          {selectedSlug === "crop-page-pdf" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Cắt lề mỗi cạnh (point)
              </label>
              <input
                type="number"
                min={0}
                max={150}
                value={marginPt}
                onChange={(e) => setMarginPt(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          )}

          {selectedSlug === "page-numbers-pdf" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">Vị trí số trang</label>
              <select
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="bottom">Chân trang (Bottom)</option>
                <option value="top">Đầu trang (Top)</option>
              </select>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-xs text-[#DC2626]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <Button type="submit" disabled={processing || loadingTools} className="w-full">
            {processing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang xử lý tệp...
              </>
            ) : (
              <>
                <Play className="h-4 w-4" />
                Thực hiện xử lý & Lưu kết quả
              </>
            )}
          </Button>
        </form>
      </Card>

      {/* Cột phải: Kết quả & Lịch sử tải xuống */}
      <div className="space-y-6 lg:col-span-7">
        <Card>
          {!result ? (
            <div className="flex min-h-[220px] flex-col items-center justify-center text-center text-slate-400">
              <FileUp className="h-10 w-10 text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-slate-600">
                Chưa có kết quả xử lý
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                Chọn công cụ và tải lên tệp thật ở bên trái. Kết quả sau xử lý được lưu vào
                Object Storage (MinIO) và có thể tải xuống ngay.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-[#16A36A]">
                  <CheckCircle2 className="h-5 w-5" />
                  <h3 className="text-base font-bold text-slate-900">{result.message}</h3>
                </div>
                <Badge tone="success">{result.status}</Badge>
              </div>

              <div className="grid gap-3 rounded-2xl bg-[#F4F7FB] p-4 text-xs sm:grid-cols-3">
                <div>
                  <div className="text-slate-500">Dung lượng đầu vào</div>
                  <div className="mt-1 font-bold text-slate-900">
                    {(result.input_size_bytes / 1024).toFixed(1)} KB
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Dung lượng đầu ra</div>
                  <div className="mt-1 font-bold text-slate-900">
                    {(result.output_size_bytes / 1024).toFixed(1)} KB
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Chênh lệch / Số trang</div>
                  <div className="mt-1 font-bold text-[#1769D2]">
                    {result.size_reduced
                      ? `Giảm ${result.size_reduction_percent}%`
                      : "Không giảm thêm"}{" "}
                    {result.output_page_count ? `• ${result.output_page_count} trang` : ""}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5">
                <div className="text-sm font-semibold text-slate-800">
                  {result.output_filename}
                </div>
                <a
                  href={pdfService.resolveDownloadUrl(result.download_url)}
                  download={result.output_filename}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#16A36A] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
                >
                  <Download className="h-4 w-4" />
                  Tải xuống tệp kết quả
                </a>
              </div>

              {(typeof result.details?.mode_note === "string" || typeof result.details?.note === "string") && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900">
                  {String(result.details?.mode_note || result.details?.note)}
                </div>
              )}

              {Array.isArray(result.details?.pages) &&
                result.details.pages.some(
                  (p) => typeof p === "object" && p !== null && "text" in p
                ) && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                      Văn bản OCR tiếng Việt nhận dạng được
                    </h4>
                    <div className="mt-2 max-h-72 space-y-3 overflow-y-auto text-sm text-slate-800">
                      {(result.details.pages as Array<{ page: number; text?: string }>).map(
                        (p) => (
                          <div key={p.page} className="rounded-xl bg-white p-3 shadow-sm">
                            <div className="text-xs font-bold text-[#1769D2]">
                              Trang {p.page}
                            </div>
                            <pre className="mt-1 whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700">
                              {p.text || "(Không có văn bản)"}
                            </pre>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )}
            </div>
          )}
        </Card>

        <Card>
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#1769D2]" />
            <h3 className="text-sm font-bold text-slate-900">Lịch sử xử lý gần đây</h3>
          </div>
          {history.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              Chưa có tác vụ nào trong phiên hiện tại.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {history.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-800">{item.action_summary}</p>
                    <p className="text-slate-400">
                      {new Date(item.created_at).toLocaleString("vi-VN")}
                    </p>
                  </div>
                  {item.download_url && (
                    <a
                      href={pdfService.resolveDownloadUrl(item.download_url)}
                      download={item.output_filename || undefined}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-[#1769D2] hover:bg-blue-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Tải lại
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
