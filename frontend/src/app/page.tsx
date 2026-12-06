"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  Download,
  Eraser,
  FileText,
  History,
  Image as ImageIcon,
  PenTool,
  Scissors,
  Search,
  Sparkles,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useSessionState } from "@/hooks/useGuestSession";
import { pdfService } from "@/services/pdfService";
import type { HistoryItem } from "@/types";

const TOOL_LABELS: Record<string, { name: string; href: string }> = {
  "split-page-range": { name: "Tách PDF", href: "/tach-pdf" },
  "split-each-page": { name: "Tách PDF từng trang", href: "/tach-pdf" },
  "split-multi-files": { name: "Chia nhóm PDF", href: "/tach-pdf" },
  "merge-pdf": { name: "Ghép PDF", href: "/xu-ly-pdf?tool=merge-pdf" },
  "compress-medium": { name: "Nén PDF", href: "/xu-ly-pdf?tool=compress-medium" },
  "pdf-to-word": { name: "Chuyển PDF sang Word", href: "/xu-ly-pdf?tool=pdf-to-word" },
  "word-to-pdf": { name: "Word sang PDF", href: "/xu-ly-pdf?tool=word-to-pdf" },
  "excel-to-pdf": { name: "Excel sang PDF", href: "/xu-ly-pdf?tool=excel-to-pdf" },
  "ocr-scanned-pdf": { name: "OCR Scanner", href: "/xu-ly-pdf?tool=ocr-scanned-pdf" },
  "compare-pdf": { name: "Document Compare", href: "/so-sanh-pdf" },
  "rotate-page-pdf": { name: "Xoay PDF", href: "/xu-ly-pdf?tool=rotate-page-pdf" },
  "delete-page-pdf": { name: "Xóa trang PDF", href: "/xu-ly-pdf?tool=delete-page-pdf" },
  "image-sharpen": { name: "Làm nét ảnh", href: "/lam-net-anh" },
  "image-remove-bg": { name: "Xóa nền ảnh AI", href: "/xoa-nen-anh" },
  "signature-bold": { name: "Làm đậm chữ ký", href: "/lam-dam-chu-ky" },
  "add-image-pdf": { name: "Ký tên PDF", href: "/ky-ten-pdf" },
};

type BentoCategory = "all" | "chinh-sua-anh" | "pdf" | "ai-ocr";

const BENTO_CARDS: Array<{
  title: string;
  desc: string;
  href: string;
  category: Exclude<BentoCategory, "all">;
  badge: string;
  badgeHot?: boolean;
  icon: "sharpen" | "erase" | "signature" | "split" | "sign" | "ai";
  spanWide?: boolean;
}> = [
  {
    title: "Xóa nền ảnh AI",
    desc: "Tách chủ thể khỏi nền tự động bằng AI trên trình duyệt, thay nền trắng/xanh & mượt viền.",
    href: "/xoa-nen-anh",
    category: "chinh-sua-anh",
    badge: "AI Mới",
    badgeHot: true,
    icon: "erase",
    spanWide: true,
  },
  {
    title: "Làm nét ảnh",
    desc: "Khử mờ Unsharp Mask, tăng tương phản và phóng to 2x theo thời gian thực.",
    href: "/lam-net-anh",
    category: "chinh-sua-anh",
    badge: "Tiện ích",
    icon: "sharpen",
  },
  {
    title: "Làm đậm chữ ký",
    desc: "Xóa sạch nền giấy xám thành PNG trong suốt, làm đậm mực và chèn ký PDF ngay.",
    href: "/lam-dam-chu-ky",
    category: "chinh-sua-anh",
    badge: "Tiện ích",
    icon: "signature",
  },
  {
    title: "Tách PDF trực quan",
    desc: "Xem trước từng trang PDF, tách theo khoảng, từng trang hoặc chia nhóm kèm file ZIP.",
    href: "/tach-pdf",
    category: "pdf",
    badge: "Phổ biến",
    icon: "split",
  },
  {
    title: "Ký tên PDF",
    desc: "Đóng chữ ký PNG trong suốt từ kho cá nhân hoặc Image Studio trực tiếp lên trang PDF.",
    href: "/ky-ten-pdf",
    category: "pdf",
    badge: "Tiện ích",
    icon: "sign",
  },
  {
    title: "AI Document & OCR",
    desc: "Tóm tắt, hỏi đáp dẫn trang tài liệu PDF bằng Gemini AI và nhận dạng chữ tiếng Việt.",
    href: "/ai-pdf",
    category: "ai-ocr",
    badge: "AI Mới",
    badgeHot: true,
    icon: "ai",
  },
];

const DEFAULT_RECENT_TOOLS = [
  { slug: "split-page-range", name: "Tách PDF", href: "/tach-pdf" },
  { slug: "merge-pdf", name: "Ghép PDF", href: "/xu-ly-pdf?tool=merge-pdf" },
  { slug: "pdf-to-word", name: "Chuyển đổi PDF", href: "/xu-ly-pdf?tool=pdf-to-word" },
  { slug: "ocr-scanned-pdf", name: "OCR Scanner", href: "/xu-ly-pdf?tool=ocr-scanned-pdf" },
];

export default function DashboardPage() {
  const router = useRouter();
  const { user, guest } = useSessionState();
  const [searchQuery, setSearchQuery] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [bentoFilter, setBentoFilter] = useState<BentoCategory>("all");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  useEffect(() => {
    let active = true;
    setLoadingHistory(true);
    pdfService
      .getHistory()
      .then((items) => {
        if (active) setHistory(items);
      })
      .catch(() => {
        if (active) setHistory([]);
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const handleToolSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    router.push(q ? `/tim-kiem?q=${encodeURIComponent(q)}` : "/tim-kiem");
  };

  const handleLaunchAi = (e: React.FormEvent) => {
    e.preventDefault();
    const q = aiPrompt.trim();
    router.push(q ? `/ai-pdf?mode=qa&q=${encodeURIComponent(q)}` : "/ai-pdf?mode=qa");
  };

  // 3. Các công cụ sử dụng gần đây (tổng hợp từ lịch sử thật, bổ sung gợi ý mặc định nếu mới)
  const recentTools = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ slug: string; name: string; href: string }> = [];
    for (const item of history) {
      if (seen.has(item.tool_slug)) continue;
      seen.add(item.tool_slug);
      const mapped = TOOL_LABELS[item.tool_slug] || {
        name: item.tool_slug,
        href: `/xu-ly-pdf?tool=${encodeURIComponent(item.tool_slug)}`,
      };
      list.push({ slug: item.tool_slug, name: mapped.name, href: mapped.href });
      if (list.length >= 4) break;
    }
    if (list.length === 0) return DEFAULT_RECENT_TOOLS;
    return list;
  }, [history]);

  // 4. Tài liệu gần đây
  const recentFiles = useMemo(
    () => history.filter((h) => h.output_filename && h.download_url).slice(0, 5),
    [history]
  );

  // 6. Thống kê số tác vụ thật từ lịch sử & phiên
  const completedCount = useMemo(
    () => history.filter((h) => h.status === "Completed").length,
    [history]
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      {/* 1. Lời chào người dùng */}
      <section className="rounded-3xl bg-gradient-to-r from-[#0F4C9C] via-[#1769D2] to-[#257DE8] p-6 text-white shadow-sm sm:p-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-100">
              OFFICE AI PRO Workspace
            </p>
            <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">
              {user ? `Xin chào, ${user.full_name}!` : "Chào mừng đến với OFFICE AI PRO"}
            </h1>
            <p className="mt-1.5 text-sm text-blue-100">
              Không gian làm việc tài liệu thông minh: Tách/Ghép PDF, OCR tiếng Việt, So sánh & Trợ lý AI.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/tach-pdf"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#0F4C9C] shadow-sm transition hover:bg-blue-50"
            >
              <Scissors className="h-4 w-4" />
              <span>Tách PDF ngay</span>
            </Link>
            <Link
              href="/ai-pdf"
              className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/15 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/25"
            >
              <Sparkles className="h-4 w-4" />
              <span>Mở AI Document</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Khu vực tìm kiếm công cụ */}
      <section>
        <Card>
          <form onSubmit={handleToolSearch} className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm kiếm công cụ xử lý tài liệu (Tách PDF, Làm nét ảnh, Xóa nền, Làm đậm chữ ký, OCR...)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-800 focus:border-[#1769D2] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1769D2] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1255AC]"
            >
              <Search className="h-4 w-4" />
              <span>Tìm kiếm</span>
            </button>
          </form>
        </Card>
      </section>

      {/* Bento Grid lọc theo danh mục (bao gồm Chỉnh sửa ảnh - Image Studio) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Image Studio & Công cụ nổi bật
            </h2>
            <p className="text-xs text-slate-500">
              Bộ công cụ xử lý ảnh AI trực tiếp trên trình duyệt và tài liệu PDF chuyên sâu
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1">
            {(
              [
                { id: "all", label: "Tất cả" },
                { id: "chinh-sua-anh", label: "Chỉnh sửa ảnh" },
                { id: "pdf", label: "PDF & Ký tên" },
                { id: "ai-ocr", label: "AI & OCR" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBentoFilter(tab.id)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  bentoFilter === tab.id
                    ? "bg-[#E5322D] text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {BENTO_CARDS.filter((c) => bentoFilter === "all" || c.category === bentoFilter).map(
            (card, idx) => {
              const IconComp =
                card.icon === "erase"
                  ? Eraser
                  : card.icon === "sharpen"
                  ? ImageIcon
                  : card.icon === "signature" || card.icon === "sign"
                  ? PenTool
                  : card.icon === "split"
                  ? Scissors
                  : Sparkles;
              return (
                <motion.div
                  key={card.href}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: idx * 0.03 }}
                  className={card.spanWide && bentoFilter === "all" ? "md:col-span-2" : ""}
                >
                  <Link
                    href={card.href}
                    className="group flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-[#F8FAFC] p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-[#E5322D]/60 hover:bg-white hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-[#E5322D]">
                          <IconComp className="h-5 w-5" />
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            card.badgeHot
                              ? "bg-[#E5322D] text-white"
                              : "bg-slate-200/80 text-slate-700"
                          }`}
                        >
                          {card.badge}
                        </span>
                      </div>
                      <h3 className="mt-4 text-base font-extrabold text-slate-900 group-hover:text-[#E5322D]">
                        {card.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{card.desc}</p>
                    </div>
                    <div className="mt-4 flex items-center gap-1 text-xs font-bold text-[#E5322D]">
                      <span>Mở công cụ</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </Link>
                </motion.div>
              );
            }
          )}
        </div>
      </section>

      {/* 6. Thống kê số tác vụ */}
      <section className="grid gap-4 sm:grid-cols-3">
        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Tổng số tác vụ gần đây</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">{history.length}</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#1769D2]">
              <Activity className="h-5 w-5" />
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Tác vụ hoàn tất</p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-700">{completedCount}</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {user ? "Tệp đầu ra khả dụng" : "Lượt miễn phí còn lại hôm nay"}
              </p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">
                {user
                  ? recentFiles.length
                  : guest
                  ? `${guest.remaining_quota}/${guest.daily_limit}`
                  : "5/5"}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <FileText className="h-5 w-5" />
            </div>
          </div>
        </Card>
      </section>

      {/* 3. Các công cụ sử dụng gần đây + 7. Khu vực AI Assistant */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7">
          <Card className="h-full">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Các công cụ sử dụng gần đây</h2>
              <Link href="/tim-kiem" className="text-xs font-semibold text-[#1769D2] hover:underline">
                Tìm công cụ khác →
              </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {recentTools.map((tool) => (
                <Link
                  key={tool.slug}
                  href={tool.href}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm font-semibold text-slate-800 transition hover:border-[#1769D2]/60 hover:bg-blue-50/40"
                >
                  <span>{tool.name}</span>
                  <ArrowRight className="h-4 w-4 text-slate-400" />
                </Link>
              ))}
            </div>
          </Card>
        </section>

        <section className="lg:col-span-5">
          <Card className="h-full border-blue-200 bg-blue-50/40">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5 text-[#1769D2]" />
              <h2 className="text-base font-bold text-slate-900">AI Assistant</h2>
            </div>
            <p className="mt-1.5 text-xs text-slate-600">
              Tóm tắt tài liệu, đặt câu hỏi trực tiếp kèm trích dẫn số trang chính xác hoặc dịch văn bản.
            </p>
            <form onSubmit={handleLaunchAi} className="mt-4 space-y-2.5">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Ví dụ: Tóm tắt các điều khoản thanh toán trong hợp đồng..."
                className="w-full rounded-xl border border-blue-200 bg-white px-3.5 py-2.5 text-xs text-slate-800 focus:border-[#1769D2] focus:outline-none"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1769D2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1255AC]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Hỏi AI Assistant</span>
                </button>
                <Link
                  href="/ai-pdf?mode=summary"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Tóm tắt tài liệu
                </Link>
              </div>
            </form>
          </Card>
        </section>
      </div>

      {/* 4. Tài liệu gần đây & 5. Lịch sử xử lý */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <Card className="h-full">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#1769D2]" />
                <h2 className="text-base font-bold text-slate-900">Tài liệu gần đây</h2>
              </div>
              <Link href="/xu-ly-hang-loat" className="text-xs font-semibold text-[#1769D2] hover:underline">
                File Manager →
              </Link>
            </div>
            {loadingHistory ? (
              <p className="text-xs text-slate-500">Đang tải danh sách tài liệu...</p>
            ) : recentFiles.length === 0 ? (
              <p className="text-xs text-slate-500">
                Chưa có tài liệu nào được xử lý trong phiên này. Hãy thử Tách PDF hoặc Nén PDF.
              </p>
            ) : (
              <div className="space-y-2">
                {recentFiles.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-800">
                        {f.output_filename}
                      </p>
                      <p className="text-[11px] text-slate-500">{f.tool_slug}</p>
                    </div>
                    {f.download_url && (
                      <a
                        href={pdfService.resolveDownloadUrl(f.download_url)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-[#1769D2] ring-1 ring-slate-200 hover:bg-blue-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Tải</span>
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </section>

        <section>
          <Card className="h-full">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900">Lịch sử xử lý</h2>
              </div>
              <Link href="/lich-su" className="text-xs font-semibold text-[#1769D2] hover:underline">
                History Center →
              </Link>
            </div>
            {loadingHistory ? (
              <p className="text-xs text-slate-500">Đang tải lịch sử xử lý...</p>
            ) : history.length === 0 ? (
              <p className="text-xs text-slate-500">Chưa ghi nhận tác vụ xử lý nào.</p>
            ) : (
              <div className="space-y-2">
                {history.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-800">{item.action_summary}</p>
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                        <Clock className="h-3 w-3" />
                        <span>{new Date(item.created_at).toLocaleString("vi-VN")}</span>
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      {item.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </section>
      </div>
    </div>
  );
}
