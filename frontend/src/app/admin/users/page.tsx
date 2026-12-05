"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2, Lock, Search, Unlock } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { Card } from "@/components/ui/Card";
import {
  adminService,
  type AdminUserDetail,
  type AdminUserItem,
} from "@/services/adminService";
import { ApiClientError } from "@/services/apiClient";

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [selected, setSelected] = useState<AdminUserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrMsg(null);
    try {
      setUsers(
        await adminService.listUsers({
          search: search || undefined,
          role: roleFilter || undefined,
          is_active: activeFilter || undefined,
        })
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Không tải được danh sách người dùng.");
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, activeFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleToggleLock = async (u: AdminUserItem) => {
    setErrMsg(null);
    setMsg(null);
    try {
      await adminService.updateUser(u.id, { is_active: !u.is_active });
      setMsg(u.is_active ? `Đã khóa tài khoản ${u.email}.` : `Đã mở khóa tài khoản ${u.email}.`);
      await load();
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : "Thao tác thất bại.");
    }
  };

  const handleRoleChange = async (u: AdminUserItem, newRole: string) => {
    setErrMsg(null);
    setMsg(null);
    try {
      await adminService.updateUser(u.id, { role: newRole });
      setMsg(`Đã cập nhật vai trò ${u.email} thành ${newRole}.`);
      await load();
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : "Đổi vai trò thất bại.");
    }
  };

  return (
    <AdminShell
      title="Quản lý người dùng"
      subtitle="Tìm kiếm, lọc, khóa/mở khóa, xem lịch sử và phân quyền (không thể tự khóa hoặc hạ quyền Admin cuối cùng)."
    >
      <Card>
        <div className="mb-4 flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo email hoặc họ tên..."
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="">Tất cả vai trò</option>
            <option value="member">Member</option>
            <option value="admin">Admin</option>
            <option value="moderator">Moderator</option>
          </select>
          <select
            value={activeFilter}
            onChange={(e) => setActiveFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="">Mọi trạng thái</option>
            <option value="true">Đang hoạt động</option>
            <option value="false">Đã khóa</option>
          </select>
        </div>

        {msg && <div className="mb-3 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-700">{msg}</div>}
        {errMsg && <div className="mb-3 rounded-xl bg-red-50 p-3 text-xs text-red-700">{errMsg}</div>}

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải người dùng...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">Tài khoản</th>
                  <th className="py-2 pr-3">Vai trò</th>
                  <th className="py-2 pr-3">Trạng thái</th>
                  <th className="py-2 pr-3">Tác vụ / Dung lượng</th>
                  <th className="py-2 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 pr-3">
                      <button
                        type="button"
                        onClick={async () => setSelected(await adminService.getUserDetail(u.id))}
                        className="text-left hover:underline"
                      >
                        <div className="font-semibold text-slate-900">{u.full_name}</div>
                        <div className="text-[11px] text-slate-500">{u.email}</div>
                      </button>
                    </td>
                    <td className="py-3 pr-3">
                      <select
                        value={u.roles[0] || "member"}
                        onChange={(e) => handleRoleChange(u, e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                      >
                        <option value="member">member</option>
                        <option value="moderator">moderator</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          u.is_active ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                        }`}
                      >
                        {u.is_active ? "Hoạt động" : "Đã khóa"}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-slate-600">
                      {u.total_jobs} lượt • {(u.storage_used_bytes / (1024 * 1024)).toFixed(2)} MB
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleLock(u)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold ${
                          u.is_active
                            ? "bg-red-50 text-red-700 hover:bg-red-100"
                            : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        }`}
                      >
                        {u.is_active ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                        {u.is_active ? "Khóa" : "Mở khóa"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {selected && (
        <Card className="mt-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Chi tiết: {selected.email}</h2>
              <p className="text-xs text-slate-500">
                Xác minh email: {selected.is_verified ? "Đã xác minh" : "Chưa xác minh"} •{" "}
                {selected.total_jobs} tác vụ
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-xs text-slate-500 hover:underline"
            >
              Đóng
            </button>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2 text-xs">
            <div>
              <div className="mb-2 font-semibold text-slate-700">Tác vụ gần đây (chỉ metadata)</div>
              {selected.recent_jobs.length === 0 ? (
                <p className="text-slate-400">Chưa có tác vụ.</p>
              ) : (
                <ul className="space-y-1">
                  {selected.recent_jobs.map((j) => (
                    <li key={j.id} className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                      {j.tool_slug} — <strong>{j.status}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <div className="mb-2 font-semibold text-slate-700">Audit logs liên quan</div>
              {selected.recent_audits.length === 0 ? (
                <p className="text-slate-400">Chưa có nhật ký.</p>
              ) : (
                <ul className="space-y-1">
                  {selected.recent_audits.map((a) => (
                    <li key={a.id} className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                      {a.action} ({a.resource_type})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Card>
      )}
    </AdminShell>
  );
}
