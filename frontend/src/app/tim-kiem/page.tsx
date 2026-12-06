"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, History, Search, Sparkles, Wrench } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { pdfService } from "@/services/pdfService";
import type { HistoryItem } from "@/types";

interface SearchableFeature {
  title: string;
  description: string;
  group: string;
  href: string;
  keywords: string;
}

const FEATURES: SearchableFeature[] = [
  {
    title: "Tách PDF",
    description: "Tách theo khoảng trang, tách từng trang hoặc chia nhóm trang có xem trước.",
    group: "PDF Tools",
    href: "/tach-pdf",
    keywords: "tach pdf split cat trang khoang trang",
  },
  {
    title: "Ghép PDF",
    description: "Kết hợp nhiều tệp PDF thành một tài liệu hoàn chỉnh.",
    group: "PDF Tools",
    href: "/xu-ly-pdf?tool=merge-pdf",
    keywords: "ghep pdf merge noi file",
  },
  {
    title: "Nén PDF",
    description: "Giảm dung lượng tài liệu PDF mà vẫn giữ rõ chữ và ảnh.",
    group: "PDF Tools",
    href: "/xu-ly-pdf?tool=compress-medium",
    keywords: "nen pdf compress giam dung luong",
  },
  {
    title: "Chuyển đổi PDF",
    description: "Chuyển đổi PDF sang Word, Excel, JPG và ngược lại.",
    group: "PDF Tools",
    href: "/xu-ly-pdf?tool=pdf-to-word",
    keywords: "chuyen doi pdf word excel anh convert",
  },
  {
    title: "Xoay trang PDF",
    description: "Xoay ngang/dọc từng trang hoặc toàn bộ tài liệu PDF.",
    group: "PDF Tools",
    href: "/xu-ly-pdf?tool=rotate-page-pdf",
    keywords: "xoay trang pdf rotate",
  },
  {
    title: "Xóa trang PDF",
    description: "Loại bỏ các trang thừa không cần thiết khỏi tài liệu PDF.",
    group: "PDF Tools",
    href: "/xu-ly-pdf?tool=delete-page-pdf",
    keywords: "xoa trang pdf delete",
  },
  {
    title: "Word sang PDF",
    description: "Chuyển tài liệu DOCX/DOC chuẩn font tiếng Việt sang PDF.",
    group: "Word Tools",
    href: "/xu-ly-pdf?tool=word-to-pdf",
    keywords: "word docx doc pdf",
  },
  {
    title: "Excel sang PDF",
    description: "Chuyển bảng tính XLSX/XLS giữ nguyên khung trang in sang PDF.",
    group: "Excel Tools",
    href: "/xu-ly-pdf?tool=excel-to-pdf",
    keywords: "excel xlsx xls bang tinh pdf",
  },
  {
    title: "OCR Scanner Tiếng Việt",
    description: "Nhận dạng chữ tiếng Việt có dấu từ file PDF scan hoặc ảnh.",
    group: "OCR Scanner",
    href: "/xu-ly-pdf?tool=ocr-scanned-pdf",
    keywords: "ocr scan nhan dang van ban tieng viet",
  },
  {
    title: "So sánh tài liệu PDF",
    description: "Đối chiếu nội dung giữa hai phiên bản PDF và xuất báo cáo.",
    group: "Document Compare",
    href: "/so-sanh-pdf",
    keywords: "so sanh compare diff doi chieu",
  },
  {
    title: "AI Document & Tóm tắt",
    description: "Tóm tắt và phân tích tài liệu PDF dài bằng Gemini AI.",
    group: "AI Document",
    href: "/ai-pdf?mode=summary",
    keywords: "ai tom tat summary document",
  },
  {
    title: "AI Assistant Hỏi đáp",
    description: "Hỏi đáp trực tiếp trên nội dung tài liệu kèm trích dẫn số trang.",
    group: "AI Assistant",
    href: "/ai-pdf?mode=qa",
    keywords: "ai assistant hoi dap qa dich",
  },
  {
    title: "File Manager (Xử lý hàng loạt)",
    description: "Quản lý nhiều tệp và hàng đợi xử lý bất đồng bộ.",
    group: "File Manager",
    href: "/xu-ly-hang-loat",
    keywords: "file manager hang loat batch",
  },
  {
    title: "Làm nét ảnh",
    description: "Khử mờ, tăng độ nét viền, tương phản và phóng to 2x ảnh theo thời gian thực.",
    group: "Chỉnh sửa ảnh",
    href: "/lam-net-anh",
    keywords: "lam net anh sharpen khu mo upscale image",
  },
  {
    title: "Xóa nền ảnh AI",
    description: "Tự động tách chủ thể khỏi nền ngay trên trình duyệt bằng AI.",
    group: "Chỉnh sửa ảnh",
    href: "/xoa-nen-anh",
    keywords: "xoa nen anh tach nen background removal ai",
  },
  {
    title: "Làm đậm chữ ký",
    description: "Lọc sạch nền giấy xám, làm đậm nét bút và xuất PNG chữ ký trong suốt.",
    group: "Chỉnh sửa ảnh",
    href: "/lam-dam-chu-ky",
    keywords: "lam dam chu ky tach nen ky ten png",
  },
  {
    title: "Ký tên PDF",
    description: "Chèn chữ ký PNG trong suốt lên trang PDF chỉ định.",
    group: "PDF Tools",
    href: "/ky-ten-pdf",
    keywords: "ky ten pdf signature chen anh",
  },
];

function SmartSearchInner() {
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [history, setHistory] = useState<HistoryItem[]>([]);

  useEffect(() => {
    setQuery(searchParams.get("q") || "");
  }, [searchParams]);

  useEffect(() => {
    pdfService
      .getHistory()
      .then(setHistory)
      .catch(() => setHistory([]));
  }, []);

  const qLower = query.trim().toLowerCase();

  const matchedFeatures = useMemo(() => {
    if (!qLower) return FEATURES;
    return FEATURES.filter(
      (f) =>
        f.title.toLowerCase().includes(qLower) ||
        f.description.toLowerCase().includes(qLower) ||
        f.group.toLowerCase().includes(qLower) ||
        f.keywords.toLowerCase().includes(qLower)
    );
  }, [qLower]);

  const matchedHistory = useMemo(() => {
    if (!qLower) return history.slice(0, 6);
    return history.filter(
      (h) =>
        h.action_summary.toLowerCase().includes(qLower) ||
        (h.output_filename || "").toLowerCase().includes(qLower) ||
        h.tool_slug.toLowerCase().includes(qLower)
    );
  }, [history, qLower]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">Smart Search</h1>
        <p className="mt-1 text-sm text-slate-600">
          Tìm nhanh tính năng xử lý tài liệu, công cụ AI, OCR và các tệp trong lịch sử gần đây.
        </p>
      </div>

      <div className="relative mb-8">
        <Search className="pointer-events-none absolute left-4 top-3.5 h-5 w-5 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Nhập từ khóa tìm kiếm (ví dụ: Tách PDF, OCR, So sánh, AI, tên file...)"
          className="w-full rounded-2xl border border-slate-300 bg-white py-3.5 pl-12 pr-4 text-sm shadow-sm focus:border-[#1769D2] focus:outline-none"
        />
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <div className="mb-3 flex items-center gap-2">
            <Wrench className="h-4 w-4 text-[#1769D2]" />
            <h2 className="text-sm font-bold text-slate-900">
              Tính năng phù hợp ({matchedFeatures.length})
            </h2>
          </div>
          {matchedFeatures.length === 0 ? (
            <Card>
              <p className="text-sm text-slate-500">Không tìm thấy công cụ nào khớp từ khóa.</p>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {matchedFeatures.map((item) => (
                <Link key={item.href + item.title} href={item.href}>
                  <Card className="h-full transition hover:border-[#1769D2]/60 hover:shadow-md">
                    <span className="inline-block rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-[#1769D2]">
                      {item.group}
                    </span>
                    <h3 className="mt-2 flex items-center justify-between text-sm font-bold text-slate-900">
                      <span>{item.title}</span>
                      <ArrowRight className="h-4 w-4 text-slate-400" />
                    </h3>
                    <p className="mt-1 text-xs text-slate-600">{item.description}</p>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4">
          <div className="mb-3 flex items-center gap-2">
            <History className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">Tài liệu & Lịch sử khớp</h2>
          </div>
          <Card>
            {matchedHistory.length === 0 ? (
              <div className="py-4 text-center text-xs text-slate-500">
                <Sparkles className="mx-auto mb-2 h-5 w-5 text-slate-300" />
                Chưa có bản ghi lịch sử khớp từ khóa.
              </div>
            ) : (
              <div className="space-y-2.5">
                {matchedHistory.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-xs"
                  >
                    <p className="font-semibold text-slate-800">{h.action_summary}</p>
                    {h.output_filename && (
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        {h.output_filename}
                      </p>
                    )}
                    {h.download_url && (
                      <a
                        href={pdfService.resolveDownloadUrl(h.download_url)}
                        className="mt-1.5 inline-block font-semibold text-[#1769D2] hover:underline"
                      >
                        Tải lại tệp →
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function SmartSearchPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Đang tải Smart Search...</div>}>
      <SmartSearchInner />
    </Suspense>
  );
}
