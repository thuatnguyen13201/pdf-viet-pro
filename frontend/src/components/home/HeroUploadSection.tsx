"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Info,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

const MAX_FILE_SIZE_MB = 50;
const ACCEPTED_EXTENSIONS = [".pdf", ".docx", ".xlsx", ".pptx", ".jpg", ".jpeg", ".png"];

export function HeroUploadSection() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const validateAndAddFiles = (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    setErrorMsg(null);
    const valid: File[] = [];

    for (const f of Array.from(incoming)) {
      const lower = f.name.toLowerCase();
      const hasAllowedExt = ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
      if (!hasAllowedExt) {
        setErrorMsg(
          `Tệp "${f.name}" không đúng định dạng hỗ trợ (${ACCEPTED_EXTENSIONS.join(", ")}).`
        );
        continue;
      }
      if (f.size === 0) {
        setErrorMsg(`Tệp "${f.name}" bị rỗng (0 byte).`);
        continue;
      }
      if (f.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
        setErrorMsg(`Tệp "${f.name}" vượt quá giới hạn ${MAX_FILE_SIZE_MB} MB.`);
        continue;
      }
      valid.push(f);
    }
    if (valid.length > 0) {
      setFiles((prev) => [...prev, ...valid]);
    }
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAnalyzeWithGemini = () => {
    const firstPdf = files.find((f) => f.name.toLowerCase().endsWith(".pdf"));
    if (!firstPdf) {
      setErrorMsg("Trợ lý AI PDF hiện hỗ trợ trực tiếp tệp định dạng .pdf.");
      return;
    }
    router.push("/ai-pdf");
  };

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-white to-[#F4F7FB] py-14 sm:py-20">
      <div className="mx-auto max-w-5xl px-4 text-center sm:px-6">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1 text-xs font-semibold text-[#1769D2]">
          <Sparkles className="h-3.5 w-3.5" />
          Tích hợp Google Gemini 4 Hydrogen — Tóm tắt & Hỏi đáp PDF dẫn nguồn trang
        </div>

        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
          Mọi công cụ xử lý PDF trong một nền tảng
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-base text-slate-600 sm:text-lg">
          Chuyển đổi, chỉnh sửa, nén và xử lý tài liệu trực tuyến nhanh chóng, đơn giản và an toàn
        </p>

        {/* Khu vực Upload kéo thả */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            validateAndAddFiles(e.dataTransfer.files);
          }}
          className={`mt-10 rounded-3xl border-2 border-dashed p-8 transition-all sm:p-10 ${
            dragging
              ? "border-[#1769D2] bg-blue-50/70 shadow-md"
              : "border-slate-300 bg-white shadow-sm hover:border-[#1769D2]/60"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPTED_EXTENSIONS.join(",")}
            className="hidden"
            onChange={(e) => validateAndAddFiles(e.target.files)}
          />

          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#1769D2]">
            <FileUp className="h-7 w-7" />
          </div>

          <h2 className="mt-4 text-lg font-bold text-slate-900">
            Kéo thả nhiều tệp vào đây hoặc chọn từ máy tính
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Hỗ trợ: <span className="font-medium text-slate-700">PDF, DOCX, XLSX, PPTX, JPG, PNG</span>{" "}
            — Giới hạn tối đa <span className="font-medium text-slate-700">{MAX_FILE_SIZE_MB} MB / tệp</span>
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button size="lg" onClick={() => inputRef.current?.click()}>
              <FileUp className="h-4 w-4" />
              Chọn tệp từ máy tính
            </Button>
            <Button
              size="lg"
              variant="outline"
              onClick={() => router.push("/xu-ly-pdf?tool=merge-pdf")}
            >
              Mở công cụ Xử lý PDF
            </Button>
            <Button
              size="lg"
              variant="outline"
              onClick={() => router.push("/ai-pdf")}
            >
              <Sparkles className="h-4 w-4 text-[#1769D2]" />
              Mở Trợ lý AI PDF
            </Button>
          </div>

          {errorMsg && (
            <div className="mt-5 flex items-center justify-center gap-2 rounded-xl bg-red-50 px-4 py-2.5 text-sm text-[#DC2626]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {files.length > 0 && (
            <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Đã chọn {files.length} tệp
                </span>
                <button
                  onClick={() => setFiles([])}
                  className="text-xs font-medium text-[#DC2626] hover:underline"
                >
                  Xóa tất cả
                </button>
              </div>
              <ul className="space-y-2">
                {files.map((f, idx) => (
                  <li
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-sm shadow-sm"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A36A]" />
                      <span className="truncate font-medium text-slate-800">{f.name}</span>
                      <span className="shrink-0 text-xs text-slate-400">
                        ({(f.size / (1024 * 1024)).toFixed(2)} MB)
                      </span>
                    </div>
                    <button
                      onClick={() => removeFile(idx)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-[#DC2626]"
                      aria-label="Xóa tệp"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => router.push("/xu-ly-pdf?tool=merge-pdf")}
                >
                  Xử lý PDF (Ghép / Nén / Tách)
                </Button>
                <Button size="sm" onClick={handleAnalyzeWithGemini}>
                  <Sparkles className="h-4 w-4" />
                  Phân tích PDF bằng Gemini AI
                </Button>
              </div>
            </div>
          )}

          <div
            id="huong-dan"
            className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-500"
          >
            <span className="inline-flex items-center gap-1">
              <Info className="h-3.5 w-3.5 text-[#1769D2]" />
              Bước 1: Chọn hoặc kéo thả tệp
            </span>
            <span>Bước 2: Chọn công cụ phù hợp</span>
            <span>Bước 3: Xác nhận & tải kết quả an toàn</span>
          </div>
        </div>
      </div>
    </section>
  );
}
