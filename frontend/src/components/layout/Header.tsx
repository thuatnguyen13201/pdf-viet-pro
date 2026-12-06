"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  FileText,
  History,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  User,
} from "lucide-react";
import { useSessionState } from "@/hooks/useGuestSession";

function UserAvatar({
  fullName,
  avatarUrl,
}: {
  fullName: string;
  avatarUrl?: string | null;
}) {
  const initial = (fullName || "U").trim().charAt(0).toUpperCase();
  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={fullName}
        referrerPolicy="no-referrer"
        className="h-7 w-7 rounded-full border border-slate-200 object-cover"
      />
    );
  }
  return (
    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1769D2] text-xs font-bold text-white">
      {initial}
    </span>
  );
}

export function Header({
  onToggleMobileSidebar,
}: {
  onToggleMobileSidebar?: () => void;
}) {
  const router = useRouter();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [imageMenuOpen, setImageMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const { user, guest, logout } = useSessionState();

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    await logout();
    router.refresh();
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    router.push(q ? `/tim-kiem?q=${encodeURIComponent(q)}` : "/tim-kiem");
  };

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-slate-200/80 bg-white/95 backdrop-blur">
      <div className="flex h-full items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          {onToggleMobileSidebar && (
            <button
              type="button"
              onClick={onToggleMobileSidebar}
              className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Mở thanh điều hướng"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}
          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#1769D2] to-[#0F4C9C] text-white shadow-sm">
              <FileText className="h-5 w-5" />
            </div>
            <span className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
              OFFICE AI <span className="text-[#1769D2]">PRO</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex ml-2">
            <Link
              href="/xu-ly-pdf?tool=pdf-to-word"
              className="rounded-xl px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              Chuyển đổi PDF
            </Link>

            <div
              className="relative"
              onMouseEnter={() => setImageMenuOpen(true)}
              onMouseLeave={() => setImageMenuOpen(false)}
            >
              <button
                type="button"
                onClick={() => setImageMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-[#E5322D] transition hover:bg-red-50"
              >
                <span>CHỈNH SỬA ẢNH</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              {imageMenuOpen && (
                <div className="absolute left-0 top-full z-50 w-64 pt-1.5">
                  <div className="rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                    <Link
                      href="/lam-net-anh"
                      onClick={() => setImageMenuOpen(false)}
                      className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <span>Làm nét ảnh</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                        Tiện ích
                      </span>
                    </Link>
                    <Link
                      href="/xoa-nen-anh"
                      onClick={() => setImageMenuOpen(false)}
                      className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <span>Xóa nền ảnh AI</span>
                      <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-[#E5322D]">
                        AI Mới
                      </span>
                    </Link>
                    <Link
                      href="/lam-dam-chu-ky"
                      onClick={() => setImageMenuOpen(false)}
                      className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <span>Làm đậm chữ ký</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                        Tiện ích
                      </span>
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </nav>
        </div>

        {/* Thanh tìm kiếm thông minh */}
        <form
          onSubmit={handleSearch}
          className="hidden max-w-md flex-1 items-center rounded-xl border border-slate-200 bg-slate-50/80 p-1 transition focus-within:border-[#1769D2] focus-within:bg-white md:flex"
        >
          <Search className="ml-2 h-4 w-4 shrink-0 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm công cụ PDF, OCR, So sánh, AI..."
            aria-label="Tìm công cụ và tài liệu"
            className="w-full bg-transparent px-2 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="submit"
            className="shrink-0 rounded-lg bg-[#1769D2] px-3 py-1 text-xs font-semibold text-white transition hover:bg-[#1255AC]"
          >
            Tìm kiếm
          </button>
        </form>

        <div className="flex items-center gap-2.5">
          {user ? (
            <div className="relative flex items-center gap-2">
              {user.roles?.includes("admin") && (
                <Link
                  href="/admin"
                  className="hidden items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 sm:inline-flex"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Quản trị
                </Link>
              )}

              <button
                type="button"
                onClick={() => setAccountMenuOpen((v) => !v)}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white py-1 pl-1.5 pr-3 text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50"
                aria-label="Menu tài khoản"
              >
                <UserAvatar fullName={user.full_name} avatarUrl={user.avatar_url} />
                <span className="max-w-[130px] truncate">{user.full_name}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg">
                  <div className="border-b border-slate-100 px-3 py-2">
                    <div className="truncate text-xs font-bold text-slate-900">{user.full_name}</div>
                    <div className="truncate text-[11px] text-slate-500">{user.email}</div>
                  </div>
                  <Link
                    href="/ho-so"
                    onClick={() => setAccountMenuOpen(false)}
                    className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <User className="h-3.5 w-3.5 text-[#1769D2]" />
                    Cài đặt & Hồ sơ
                  </Link>
                  <Link
                    href="/lich-su"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <History className="h-3.5 w-3.5 text-[#1769D2]" />
                    History Center
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Đăng xuất
                  </button>
                </div>
              )}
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
                className="whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 sm:text-sm"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="whitespace-nowrap rounded-xl bg-[#1769D2] px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#1255AC] sm:text-sm"
              >
                Đăng ký
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
