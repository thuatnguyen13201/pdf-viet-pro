"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, RotateCcw, XCircle } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { Card } from "@/components/ui/Card";
import { adminService, type AdminJobItem } from "@/services/adminService";

export default function AdminJobsPage() {
  const [jobs, setJobs] = useState<AdminJobItem[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [toolFilter, setToolFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setJobs(
        await adminService.listJobs({
          status: statusFilter || undefined,
          tool_slug: toolFilter || undefined,
        })
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter, toolFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCancel = async (id: string) => {
    await adminService.cancelJob(id);
    setMsg("Đã hủy công việc.");
    await load();
  };

  const handleRetry = async (id: string) => {
    await adminService.retryJob(id);
    setMsg("Đã đưa công việc vào hàng đợi thử lại.");
    await load();
  };

  return (
    <AdminShell
      title="Quản lý Công việc (Jobs)"
      subtitle="Giám sát trạng thái xử lý, thời gian thực thi và lỗi. Không hiển thị hoặc tải nội dung tệp riêng tư của người dùng."
    >
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="completed">Hoàn thành</option>
            <option value="processing">Đang xử lý</option>
            <option value="queued">Đang chờ (queued)</option>
            <option value="failed">Thất bại</option>
            <option value="cancelled">Đã hủy</option>
          </select>
          <input
            type="text"
            value={toolFilter}
            onChange={(e) => setToolFilter(e.target.value)}
            placeholder="Lọc theo slug công cụ..."
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Làm mới
          </button>
          {msg && <span className="text-xs font-semibold text-emerald-700">{msg}</span>}
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải danh sách job...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">Công cụ / Tệp</th>
                  <th className="py-2 pr-3">Chủ sở hữu</th>
                  <th className="py-2 pr-3">Trạng thái</th>
                  <th className="py-2 pr-3">Thời gian</th>
                  <th className="py-2 pr-3">Lỗi</th>
                  <th className="py-2 text-right">Điều khiển</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {jobs.map((j) => {
                  const st = j.status.toLowerCase();
                  return (
                    <tr key={j.id}>
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-slate-800">{j.tool_slug}</div>
                        <div className="text-[11px] text-slate-400">{j.source_filename || "—"}</div>
                      </td>
                      <td className="py-3 pr-3 text-slate-600">{j.owner_label}</td>
                      <td className="py-3 pr-3">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold">
                          {j.status} ({j.progress_percent}%)
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-slate-500">
                        {j.duration_seconds !== null ? `${j.duration_seconds}s` : "—"}
                      </td>
                      <td className="py-3 pr-3 text-red-600">{j.error_message || "—"}</td>
                      <td className="py-3 text-right space-x-1.5">
                        {["pending", "queued", "processing"].includes(st) && (
                          <button
                            type="button"
                            onClick={() => handleCancel(j.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-100"
                          >
                            <XCircle className="h-3 w-3" /> Hủy
                          </button>
                        )}
                        {st === "failed" && (
                          <button
                            type="button"
                            onClick={() => handleRetry(j.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            <RotateCcw className="h-3 w-3" /> Retry
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </AdminShell>
  );
}
