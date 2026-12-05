"use client";

import React, { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  FileCheck2,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { aiService } from "@/services/aiService";
import { ApiClientError } from "@/services/apiClient";
import type { AiTaskType, PdfAnalyzeResult, PdfTriageResult } from "@/types";

const VALID_MODES: AiTaskType[] = ["summary", "qa", "translate_en_vi", "translate_vi_en"];

export function GeminiPdfWorkbench() {
  const searchParams = useSearchParams();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [taskType, setTaskType] = useState<AiTaskType>("summary");

  useEffect(() => {
    const mode = searchParams.get("mode") as AiTaskType | null;
    if (mode && VALID_MODES.includes(mode)) {
      setTaskType(mode);
    }
  }, [searchParams]);
  const [promptText, setPromptText] = useState("");
  const [userConsent, setUserConsent] = useState(false);

  const [loadingAnalyze, setLoadingAnalyze] = useState(false);
  const [loadingTriage, setLoadingTriage] = useState(false);
  const [loadingFollowUp, setLoadingFollowUp] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<PdfAnalyzeResult | null>(null);
  const [triage, setTriage] = useState<PdfTriageResult | null>(null);
  const [followUpText, setFollowUpText] = useState("");

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const f = e.target.files?.[0] || null;
    if (f && !f.name.toLowerCase().endsWith(".pdf")) {
      setErrorMsg("Vui lòng chọn tệp có định dạng .pdf hợp lệ.");
      return;
    }
    setSelectedFile(f);
    setResult(null);
    setTriage(null);
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMsg("Vui lòng chọn tệp PDF trước khi phân tích.");
      return;
    }
    if (!userConsent) {
      setErrorMsg(
        "Bạn cần tích xác nhận đồng ý gửi dữ liệu PDF lên Gemini AI trước khi tiếp tục."
      );
      return;
    }

    setErrorMsg(null);
    setLoadingAnalyze(true);
    try {
      const data = await aiService.analyzePdf({
        file: selectedFile,
        taskType,
        promptText,
        userConsent,
      });
      setResult(data);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Không thể phân tích tài liệu PDF vào lúc này."
      );
    } finally {
      setLoadingAnalyze(false);
    }
  };

  const handleTriage = async () => {
    if (!selectedFile) {
      setErrorMsg("Vui lòng chọn tệp PDF trước khi phân loại thông minh.");
      return;
    }
    if (!userConsent) {
      setErrorMsg(
        "Bạn cần tích xác nhận đồng ý gửi dữ liệu PDF lên Gemini AI trước khi tiếp tục."
      );
      return;
    }

    setErrorMsg(null);
    setLoadingTriage(true);
    try {
      const data = await aiService.triagePdf({
        file: selectedFile,
        userConsent,
      });
      setTriage(data);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Không thể phân loại tài liệu bằng Gemini Decisions API."
      );
    } finally {
      setLoadingTriage(false);
    }
  };

  const handleFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result || !followUpText.trim()) return;
    setErrorMsg(null);
    setLoadingFollowUp(true);
    try {
      const nextResult = await aiService.askFollowUp({
        conversationId: result.conversation_id,
        question: followUpText.trim(),
        userConsent,
      });
      setResult(nextResult);
      setFollowUpText("");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Không thể gửi câu hỏi tiếp theo."
      );
    } finally {
      setLoadingFollowUp(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Cột trái: Tải tệp & Cấu hình Gemini */}
      <Card className="lg:col-span-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Sparkles className="h-5 w-5 text-[#1769D2]" />
            Trợ lý AI PDF (Gemini)
          </h2>
          <Badge tone="primary">gemini-4-hydrogen</Badge>
        </div>
        <p className="mt-1.5 text-xs text-slate-500">
          Đọc hiểu đa phương thức văn bản, bảng biểu và biểu đồ trong PDF, trả lời có dẫn nguồn trang.
        </p>

        <form onSubmit={handleAnalyze} className="mt-5 space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700">
              1. Chọn tệp PDF (tối đa 50 MB)
            </label>
            <input
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleFileChange}
              className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-[#1769D2] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-[#1255AC]"
            />
            {selectedFile && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#16A36A]">
                <FileCheck2 className="h-3.5 w-3.5" />
                {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700">
              2. Chọn tác vụ AI
            </label>
            <select
              value={taskType}
              onChange={(e) => setTaskType(e.target.value as AiTaskType)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-[#1769D2] focus:outline-none"
            >
              <option value="summary">Tóm tắt PDF toàn diện</option>
              <option value="qa">Hỏi đáp theo nội dung PDF</option>
              <option value="translate_en_vi">Dịch tài liệu Anh → Việt</option>
              <option value="translate_vi_en">Dịch tài liệu Việt → Anh</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700">
              3. Câu hỏi hoặc yêu cầu cụ thể {taskType === "qa" ? "(Bắt buộc)" : "(Tùy chọn)"}
            </label>
            <textarea
              rows={3}
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              placeholder={
                taskType === "qa"
                  ? "Ví dụ: Điều khoản phạt vi phạm hợp đồng ở trang nào và mức phạt bao nhiêu?"
                  : "Ví dụ: Tập trung vào các số liệu tài chính và kết luận chính..."
              }
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-[#1769D2] focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={userConsent}
              onChange={(e) => setUserConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#1769D2]"
            />
            <span>
              Tôi đồng ý gửi nội dung tài liệu PDF này lên dịch vụ{" "}
              <strong>Google Gemini API</strong> thông qua máy chủ PDF VIỆT PRO để phân tích.
            </span>
          </label>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-xs text-[#DC2626]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-2.5">
            <Button type="submit" disabled={loadingAnalyze} className="flex-1">
              {loadingAnalyze ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang xử lý...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Phân tích bằng Gemini
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={loadingTriage}
              onClick={handleTriage}
            >
              {loadingTriage ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="h-4 w-4 text-[#1769D2]" />
              )}
              Phân loại thông minh
            </Button>
          </div>
        </form>
      </Card>

      {/* Cột phải: Kết quả phân tích, trích dẫn trang & hỏi tiếp */}
      <div className="space-y-6 lg:col-span-7">
        {triage && (
          <Card className="border-blue-200 bg-blue-50/40">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Kết quả phân loại nhanh ({triage.model_used})
              </h3>
              <Badge tone="primary">{triage.page_count} trang</Badge>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-white p-3 text-xs shadow-sm">
                <div className="text-slate-500">PDF Scan</div>
                <div className="mt-1 font-bold text-slate-900">
                  {triage.is_scanned_pdf ? "Có (nên chạy OCR)" : "Văn bản số"}
                </div>
                <div className="text-[11px] text-slate-400">
                  Độ tin cậy: {(triage.is_scanned_confidence * 100).toFixed(0)}%
                </div>
              </div>
              <div className="rounded-xl bg-white p-3 text-xs shadow-sm">
                <div className="text-slate-500">Bảng biểu dày đặc</div>
                <div className="mt-1 font-bold text-slate-900">
                  {triage.has_dense_tables ? "Có bảng biểu" : "Ít / không có bảng"}
                </div>
                <div className="text-[11px] text-slate-400">
                  Độ tin cậy: {(triage.has_dense_tables_confidence * 100).toFixed(0)}%
                </div>
              </div>
              <div className="rounded-xl bg-white p-3 text-xs shadow-sm">
                <div className="text-slate-500">Dữ liệu nhạy cảm</div>
                <div className="mt-1 font-bold text-slate-900">
                  {triage.contains_sensitive_info ? "Cần lưu ý che" : "Không phát hiện"}
                </div>
                <div className="text-[11px] text-slate-400">
                  Độ tin cậy: {(triage.contains_sensitive_info_confidence * 100).toFixed(0)}%
                </div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-600">Công cụ đề xuất:</span>
              {triage.recommended_tools.map((slug) => (
                <Badge key={slug} tone="success">
                  {slug}
                </Badge>
              ))}
            </div>
          </Card>
        )}

        <Card className="min-h-[380px]">
          {!result ? (
            <div className="flex h-full min-h-[320px] flex-col items-center justify-center text-center text-slate-400">
              <BookOpen className="h-10 w-10 text-slate-300" />
              <p className="mt-3 text-sm font-medium text-slate-600">
                Chưa có kết quả phân tích AI
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                Tải lên tệp PDF ở bên trái, tích xác nhận đồng ý xử lý AI và nhấn{" "}
                <strong>Phân tích bằng Gemini</strong> để xem tóm tắt, câu trả lời và trích dẫn số trang.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{result.filename}</h3>
                  <p className="text-xs text-slate-500">
                    {result.page_count} trang • Model: {result.model_used} • Token: {result.total_tokens}
                  </p>
                </div>
                <Badge tone={result.analysis.has_sufficient_info ? "success" : "warning"}>
                  {result.analysis.has_sufficient_info
                    ? "Đủ căn cứ từ tài liệu"
                    : "Không đủ thông tin trong PDF"}
                </Badge>
              </div>

              {!result.analysis.has_sufficient_info && (
                <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Hệ thống phát hiện tài liệu không chứa thông tin cho câu hỏi này và đã từ chối suy diễn ngoài văn bản gốc.
                  </span>
                </div>
              )}

              <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                {result.analysis.answer_markdown}
              </div>

              {result.analysis.citations.length > 0 && (
                <div className="rounded-2xl bg-[#F4F7FB] p-4">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Nguồn trang tham chiếu ({result.analysis.citations.length})
                  </h4>
                  <ul className="mt-2.5 space-y-2">
                    {result.analysis.citations.map((cit, idx) => (
                      <li
                        key={idx}
                        className="rounded-xl border border-slate-200/80 bg-white p-3 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#1769D2]">Trang {cit.page_number}</span>
                          <span className="text-slate-400">
                            Liên quan: {(cit.relevance_score * 100).toFixed(0)}%
                          </span>
                        </div>
                        <p className="mt-1 text-slate-600">“{cit.quote_excerpt}”</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Hỏi tiếp nối nhiều lượt bằng previous_interaction_id */}
              <form onSubmit={handleFollowUp} className="border-t border-slate-100 pt-4">
                <label className="block text-xs font-semibold text-slate-600">
                  Hỏi tiếp về tài liệu này (giữ ngữ cảnh Gemini Interactions API)
                </label>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={followUpText}
                    onChange={(e) => setFollowUpText(e.target.value)}
                    placeholder="Nhập câu hỏi tiếp theo..."
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#1769D2] focus:outline-none"
                  />
                  <Button type="submit" disabled={loadingFollowUp || !followUpText.trim()}>
                    {loadingFollowUp ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Gửi
                  </Button>
                </div>
              </form>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
