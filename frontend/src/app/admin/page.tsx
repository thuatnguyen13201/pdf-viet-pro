"use client";

import React, { useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { Card } from "@/components/ui/Card";
import { adminService, type AdminDashboard } from "@/services/adminService";

function fmtMB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      setData(await adminService.getDashboard());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không tải được dữ liệu Dashboard.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <AdminShell
      title="Tổng quan hệ thống"
      subtitle="Số liệu trực tiếp từ PostgreSQL, Redis, MinIO và Celery Workers."
    >
      <div className="mb-4 flex justify-end">
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Làm mới
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-12 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang tổng hợp số liệu...
        </div>
      ) : errorMsg || !data ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {errorMsg || "Chưa có dữ liệu."}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card>
              <div className="text-xs text-slate-500">Tổng người dùng</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{data.total_users}</div>
              <div className="mt-1 text-xs text-emerald-700">+{data.new_users_7d} mới trong 7 ngày</div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">Tổng tệp & Lưu trữ DB</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{data.total_files} tệp</div>
              <div className="mt-1 text-xs text-slate-600">{fmtMB(data.total_storage_bytes)}</div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">Lượt xử lý PDF / OCR / Batch</div>
              <div className="mt-1 text-2xl font-bold text-[#1769D2]">{data.total_jobs}</div>
              <div className="mt-1 text-xs text-slate-600">
                Thành công: <strong className="text-emerald-700">{data.completed_jobs}</strong> • Thất bại:{" "}
                <strong className="text-red-600">{data.failed_jobs}</strong>
              </div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">Số lượt trả lời AI PDF</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{data.ai_usage_count}</div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">Batch đang xử lý</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{data.active_batches}</div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">MinIO Object Storage</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{data.minio_object_count} đối tượng</div>
              <div className="mt-1 text-xs text-slate-600">{fmtMB(data.minio_total_bytes)}</div>
            </Card>
          </div>

          <Card>
            <h2 className="mb-3 text-sm font-bold text-slate-900">Trạng thái dịch vụ nền tảng</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { label: "PostgreSQL", status: data.database_status },
                { label: "Redis Cache & Broker", status: data.redis_status },
                { label: "Celery Workers", status: data.worker_status },
              ].map((svc) => (
                <div
                  key={svc.label}
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-xs"
                >
                  <span className="font-semibold text-slate-700">{svc.label}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      svc.status === "ok"
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {svc.status === "ok" ? "Hoạt động" : "Chưa khả dụng"}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </AdminShell>
  );
}
