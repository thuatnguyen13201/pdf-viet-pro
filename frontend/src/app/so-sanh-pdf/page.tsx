"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileDiff,
  FileText,
  GitCompare,
  Loader2,
  UploadCloud,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { ApiClientError } from "@/services/apiClient";
import { pdfService } from "@/services/pdfService";
import type { PdfCompareResult } from "@/types";

export default function ComparePdfPage() {
  const [fileA, setFileA] = useState<File | null>(null);
  const [fileB, setFileB] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<PdfCompareResult | null>(null);

  const handleCompare = async () => {
    if (!fileA || !fileB) {
      setErrorMsg("Vui lòng chọn đầy đủ cả 2 tệp PDF để đối chiếu.");
      return;
    }
    setErrorMsg(null);
    setLoading(true);
    try {
      const data = await pdfService.comparePdfs(fileA, fileB);
      setResult(data);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : "Không thể so sánh 2 tài liệu này."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6">
        <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#1769D2]">
          <GitCompare className="h-3.5 w-3.5" />
          <span>Document Compare</span>
        </div>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900 sm:text-3xl">
          So sánh tài liệu PDF
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Đối chiếu nội dung từng trang giữa hai phiên bản PDF và xuất báo cáo khác biệt chi tiết.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {[
          { label: "Tài liệu gốc (Phiên bản A)", file: fileA, setter: setFileA },
          { label: "Tài liệu đối chiếu (Phiên bản B)", file: fileB, setter: setFileB },
        ].map((slot) => (
          <Card key={slot.label}>
            <p className="text-sm font-bold text-slate-900">{slot.label}</p>
            <label className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center transition hover:border-[#1769D2]">
              <input
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files?.[0] || null;
                  slot.setter(picked);
                  setResult(null);
                }}
              />
              {slot.file ? (
                <>
                  <FileText className="h-8 w-8 text-[#1769D2]" />
                  <span className="mt-2 text-sm font-semibold text-slate-900">{slot.file.name}</span>
                  <span className="text-xs text-slate-500">
                    {(slot.file.size / 1024).toFixed(1)} KB · Bấm để đổi tệp
                  </span>
                </>
              ) : (
                <>
                  <UploadCloud className="h-8 w-8 text-slate-400" />
                  <span className="mt-2 text-xs font-semibold text-slate-700">
                    Bấm để chọn tệp PDF
                  </span>
                </>
              )}
            </label>
          </Card>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!fileA || !fileB || loading}
          onClick={handleCompare}
          className="inline-flex items-center gap-2 rounded-xl bg-[#1769D2] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#1256ae] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Đang đối chiếu...</span>
            </>
          ) : (
            <>
              <FileDiff className="h-4 w-4" />
              <span>So sánh ngay</span>
            </>
          )}
        </button>

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {result && (
        <div className="mt-8 space-y-4">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-7 w-7 text-emerald-600" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">{result.message}</h2>
                  <p className="text-xs text-slate-500">
                    {result.file_a_name} ({result.total_pages_a} trang) vs {result.file_b_name} (
                    {result.total_pages_b} trang)
                  </p>
                </div>
              </div>
              <a
                href={pdfService.resolveDownloadUrl(result.report_download_url)}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <Download className="h-4 w-4" />
                <span>Tải báo cáo PDF</span>
              </a>
            </div>
          </Card>

          <div className="space-y-3">
            {result.page_diffs.map((page) => (
              <Card key={page.page_number}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">Trang {page.page_number}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      page.is_changed
                        ? "bg-amber-100 text-amber-800"
                        : "bg-emerald-100 text-emerald-700"
                    }`}
                  >
                    Tương đồng {page.similarity_percent}% ·{" "}
                    {page.is_changed ? "Có thay đổi" : "Giống nhau"}
                  </span>
                </div>
                {(page.removed_lines.length > 0 || page.added_lines.length > 0) && (
                  <div className="mt-3 space-y-1 rounded-xl bg-slate-50 p-3 font-mono text-xs">
                    {page.removed_lines.map((ln, idx) => (
                      <div key={`r-${idx}`} className="text-red-700">
                        - {ln}
                      </div>
                    ))}
                    {page.added_lines.map((ln, idx) => (
                      <div key={`a-${idx}`} className="text-emerald-700">
                        + {ln}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
