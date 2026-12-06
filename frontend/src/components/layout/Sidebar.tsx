"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Bot,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GitCompare,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  ScanText,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { useSessionState } from "@/hooks/useGuestSession";

const PDF_SUBMENU = [
  { label: "Ghép PDF", href: "/xu-ly-pdf?tool=merge-pdf" },
  { label: "Tách PDF", href: "/tach-pdf" },
  { label: "Nén PDF", href: "/xu-ly-pdf?tool=compress-medium" },
  { label: "Chuyển đổi PDF", href: "/xu-ly-pdf?tool=pdf-to-word" },
  { label: "Xoay PDF", href: "/xu-ly-pdf?tool=rotate-page-pdf" },
  { label: "Xóa trang PDF", href: "/xu-ly-pdf?tool=delete-page-pdf" },
  { label: "Ký tên PDF", href: "/ky-ten-pdf" },
];

const IMAGE_SUBMENU = [
  { label: "Làm nét ảnh", href: "/lam-net-anh" },
  { label: "Xóa nền ảnh AI", href: "/xoa-nen-anh" },
  { label: "Làm đậm chữ ký", href: "/lam-dam-chu-ky" },
];

const SIDEBAR_LINKS = [
  { label: "Word Tools", href: "/xu-ly-pdf?tool=word-to-pdf", icon: FileText },
  { label: "Excel Tools", href: "/xu-ly-pdf?tool=excel-to-pdf", icon: FileSpreadsheet },
  { label: "AI Document", href: "/ai-pdf?mode=summary", icon: Sparkles },
  { label: "OCR Scanner", href: "/xu-ly-pdf?tool=ocr-scanned-pdf", icon: ScanText },
  { label: "Document Compare", href: "/so-sanh-pdf", icon: GitCompare },
  { label: "AI Assistant", href: "/ai-pdf?mode=qa", icon: Bot },
  { label: "File Manager", href: "/xu-ly-hang-loat", icon: FolderOpen },
  { label: "Smart Search", href: "/tim-kiem", icon: Search },
  { label: "History Center", href: "/lich-su", icon: History },
  { label: "Cài đặt", href: "/ho-so", icon: Settings },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useSessionState();

  const currentTool = searchParams.get("tool");
  const currentMode = searchParams.get("mode");
  const fullPath =
    pathname === "/xu-ly-pdf" && currentTool
      ? `${pathname}?tool=${currentTool}`
      : pathname === "/ai-pdf" && currentMode
      ? `${pathname}?mode=${currentMode}`
      : pathname;

  const isPdfGroupActive =
    pathname === "/tach-pdf" ||
    (pathname === "/xu-ly-pdf" &&
      currentTool !== "word-to-pdf" &&
      currentTool !== "excel-to-pdf" &&
      currentTool !== "ocr-scanned-pdf");

  const [pdfOpen, setPdfOpen] = useState(true);
  const [imageOpen, setImageOpen] = useState(true);
  const isImageGroupActive =
    pathname === "/lam-net-anh" ||
    pathname === "/xoa-nen-anh" ||
    pathname === "/lam-dam-chu-ky";

  const isLinkActive = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href.includes("?")) return fullPath === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="flex h-full flex-col justify-between overflow-y-auto px-3 py-4">
      <div className="space-y-1">
        {/* 1. Tổng quan */}
        <Link
          href="/"
          onClick={onNavigate}
          className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
            isLinkActive("/")
              ? "bg-[#1769D2] text-white shadow-sm"
              : "text-slate-700 hover:bg-slate-100"
          }`}
        >
          <LayoutDashboard className="h-4 w-4 shrink-0" />
          <span>Tổng quan</span>
        </Link>

        {/* 2. PDF Tools (nhóm có submenu) */}
        <div className="pt-0.5">
          <button
            type="button"
            onClick={() => setPdfOpen((v) => !v)}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
              isPdfGroupActive
                ? "bg-blue-50 text-[#1769D2]"
                : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            <span className="flex items-center gap-3">
              <Wrench className="h-4 w-4 shrink-0" />
              <span>PDF Tools</span>
            </span>
            {pdfOpen ? (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {pdfOpen && (
            <div className="mt-1 space-y-0.5 border-l-2 border-slate-200 pl-3 ml-4">
              {PDF_SUBMENU.map((sub) => {
                const active = isLinkActive(sub.href);
                return (
                  <Link
                    key={sub.href}
                    href={sub.href}
                    onClick={onNavigate}
                    className={`block rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                      active
                        ? "bg-blue-50 font-semibold text-[#1769D2]"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    {sub.label}
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Chỉnh sửa ảnh (Image Studio) */}
        <div className="pt-0.5">
          <button
            type="button"
            onClick={() => setImageOpen((v) => !v)}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
              isImageGroupActive
                ? "bg-red-50 text-[#E5322D]"
                : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            <span className="flex items-center gap-3">
              <ImageIcon className="h-4 w-4 shrink-0" />
              <span>Chỉnh sửa ảnh</span>
            </span>
            {imageOpen ? (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {imageOpen && (
            <div className="mt-1 space-y-0.5 border-l-2 border-red-200 pl-3 ml-4">
              {IMAGE_SUBMENU.map((sub) => {
                const active = isLinkActive(sub.href);
                return (
                  <Link
                    key={sub.href}
                    href={sub.href}
                    onClick={onNavigate}
                    className={`block rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                      active
                        ? "bg-red-50 font-semibold text-[#E5322D]"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    {sub.label}
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* 3..12. Các mục độc lập */}
        {SIDEBAR_LINKS.map((item) => {
          const Icon = item.icon;
          const active = isLinkActive(item.href);
          return (
            <Link
              key={item.href + item.label}
              href={item.href}
              onClick={onNavigate}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-[#1769D2] font-semibold text-white shadow-sm"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>

      {user?.roles?.includes("admin") && (
        <div className="mt-6 border-t border-slate-200 pt-3">
          <Link
            href="/admin"
            onClick={onNavigate}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
              pathname.startsWith("/admin")
                ? "bg-amber-100 text-amber-900"
                : "text-amber-800 hover:bg-amber-50"
            }`}
          >
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>Quản trị hệ thống</span>
          </Link>
        </div>
      )}
    </div>
  );
}

export function Sidebar({
  mobileOpen,
  onCloseMobile,
}: {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="sticky top-16 h-[calc(100vh-4rem)]">
          <Suspense fallback={<div className="p-4 text-xs text-slate-400">Đang tải menu...</div>}>
            <SidebarContent />
          </Suspense>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/40" onClick={onCloseMobile} />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="text-sm font-extrabold text-slate-900">OFFICE AI PRO</span>
              <button
                type="button"
                onClick={onCloseMobile}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Đóng menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <Suspense fallback={null}>
                <SidebarContent onNavigate={onCloseMobile} />
              </Suspense>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
