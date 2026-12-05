"use client";

import React, { useState } from "react";
import Link from "next/link";
import { FileText, Menu, Sparkles, X, LogOut, UserCheck } from "lucide-react";
import { useSessionState } from "@/hooks/useGuestSession";
import { authService } from "@/services/authService";

const NAV_LINKS = [
  { href: "/", label: "Trang chủ" },
  { href: "/xu-ly-pdf", label: "Xử lý PDF" },
  { href: "/xu-ly-hang-loat", label: "Hàng loạt" },
  { href: "/cong-cu", label: "48 Công cụ" },
  { href: "/ai-pdf", label: "AI PDF" },
  { href: "/lich-su", label: "Lịch sử" },
];

export function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { user, guest, setUser } = useSessionState();

  const handleLogout = async () => {
    await authService.logout();
    setUser(null);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1769D2] text-white shadow-sm">
            <FileText className="h-5 w-5" />
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-900">
            PDF <span className="text-[#1769D2]">VIỆT</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-6 lg:flex">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href + item.label}
              href={item.href}
              className="flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-[#1769D2]"
            >
              {item.href === "/ai-pdf" && <Sparkles className="h-4 w-4 text-[#1769D2]" />}
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          {user ? (
            <div className="flex items-center gap-2.5">
              {user.roles?.includes("admin") && (
                <Link
                  href="/admin"
                  className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                >
                  Quản trị
                </Link>
              )}
              <Link
                href="/ho-so"
                className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#1769D2] hover:bg-blue-100"
              >
                <UserCheck className="h-3.5 w-3.5" />
                {user.full_name}
              </Link>
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Đăng xuất
              </button>
            </div>
          ) : (
            <>
              {guest && (
                <span className="hidden rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 xl:inline-flex">
                  Khách: còn {guest.remaining_quota}/{guest.daily_limit} lượt
                </span>
              )}
              <Link
                href="/login"
                className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="rounded-xl bg-[#1769D2] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1255AC]"
              >
                Đăng ký
              </Link>
            </>
          )}
        </div>

        <button
          onClick={() => setMenuOpen((v) => !v)}
          className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
          aria-label="Mở menu"
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {menuOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 lg:hidden">
          <div className="flex flex-col gap-3">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href + item.label}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-2 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {item.label}
              </Link>
            ))}
            <hr className="border-slate-200" />
            <div className="flex gap-2">
              <Link
                href="/login"
                onClick={() => setMenuOpen(false)}
                className="flex-1 rounded-xl border border-slate-200 py-2 text-center text-sm font-semibold text-slate-700"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                onClick={() => setMenuOpen(false)}
                className="flex-1 rounded-xl bg-[#1769D2] py-2 text-center text-sm font-semibold text-white"
              >
                Đăng ký
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
