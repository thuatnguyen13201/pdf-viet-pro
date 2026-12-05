"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Search } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { Card } from "@/components/ui/Card";
import { adminService, type AdminAuditLog } from "@/services/adminService";

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AdminAuditLog[]>([]);
  const [actionFilter, setActionFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setLogs(
        await adminService.listAuditLogs({
          action: actionFilter || undefined,
          search: search || undefined,
        })
      );
    } finally {
      setLoading(false);
    }
  }, [actionFilter, search]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <AdminShell
      title="Nhật ký kiểm toán (Audit Logs)"
      subtitle="Ghi nhận đăng nhập, đăng xuất, đổi vai trò, khóa tài khoản, xóa tệp TTL, thay đổi cấu hình và thao tác nhạy cảm."
    >
      <Card>
        <div className="mb-4 flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo email, IP, resource..."
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="">Tất cả hành động</option>
            <option value="user_login">Đăng nhập</option>
            <option value="user_logout">Đăng xuất</option>
            <option value="admin_role_changed">Đổi vai trò</option>
            <option value="admin_user_locked">Khóa tài khoản</option>
            <option value="ttl_file_deleted">Xóa tệp TTL</option>
            <option value="admin_settings_updated">Đổi cấu hình</option>
            <option value="admin_tool_updated">Cập nhật công cụ</option>
            <option value="admin_job_cancelled">Hủy job</option>
          </select>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Làm mới
          </button>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải audit logs...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">Thời gian</th>
                  <th className="py-2 pr-3">Hành động</th>
                  <th className="py-2 pr-3">Người thực hiện</th>
                  <th className="py-2 pr-3">Đối tượng</th>
                  <th className="py-2">IP / Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 pr-3 text-slate-500">
                      {new Date(l.created_at).toLocaleString("vi-VN")}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold text-[#1769D2]">{l.action}</td>
                    <td className="py-2.5 pr-3 text-slate-700">{l.actor_email || "Hệ thống"}</td>
                    <td className="py-2.5 pr-3 text-slate-600">
                      {l.resource_type} {l.resource_id ? `(${l.resource_id.slice(0, 8)})` : ""}
                    </td>
                    <td className="py-2.5 text-slate-500">
                      {l.ip_address || "—"} {l.details ? `• ${JSON.stringify(l.details).slice(0, 80)}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </AdminShell>
  );
}
