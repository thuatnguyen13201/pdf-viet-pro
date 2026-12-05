"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Briefcase,
  FileClock,
  HardDrive,
  LayoutDashboard,
  Loader2,
  Settings,
  ShieldAlert,
  Users,
  Wrench,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { useSessionState } from "@/hooks/useGuestSession";

const ADMIN_NAV = [
  { href: "/admin", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/admin/users", label: "Người dùng", icon: Users },
  { href: "/admin/tools", label: "48 Công cụ", icon: Wrench },
  { href: "/admin/jobs", label: "Công việc (Jobs)", icon: Briefcase },
  { href: "/admin/storage", label: "Lưu trữ & TTL", icon: HardDrive },
  { href: "/admin/settings", label: "Cấu hình hệ thống", icon: Settings },
  { href: "/admin/audit-logs", label: "Nhật ký kiểm toán", icon: FileClock },
  { href: "/admin/system-health", label: "Sức khỏe hệ thống", icon: Activity },
];

export function AdminShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { user, loading } = useSessionState();
  const isAdmin = Boolean(user?.roles?.includes("admin"));

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-slate-900">
      <Header />
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {loading ? (
          <div className="flex items-center gap-2 py-12 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang xác thực quyền quản trị...
          </div>
        ) : !isAdmin ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
            <ShieldAlert className="mx-auto h-10 w-10 text-red-600" />
            <h1 className="mt-3 text-lg font-bold text-slate-900">
              Không có quyền truy cập khu vực Quản trị
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Vui lòng đăng nhập bằng tài khoản có vai trò Quản trị viên (Admin) được xác thực từ Backend.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <Link
                href="/login"
                className="rounded-xl bg-[#1769D2] px-4 py-2 text-xs font-semibold text-white"
              >
                Đăng nhập
              </Link>
              <Link
                href="/"
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Về trang chủ
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            <aside className="lg:col-span-3">
              <nav className="space-y-1 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Bảng điều khiển Quản trị
                </div>
                {ADMIN_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                        active
                          ? "bg-[#1769D2] text-white shadow-sm"
                          : "text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </aside>

            <section className="lg:col-span-9">
              <div className="mb-5">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
                {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
              </div>
              {children}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
