"use client";

import React, { useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { Card } from "@/components/ui/Card";
import { adminService, type AdminSystemHealth } from "@/services/adminService";

export default function AdminSystemHealthPage() {
  const [health, setHealth] = useState<AdminSystemHealth | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      setHealth(await adminService.getSystemHealth());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <AdminShell
      title="Sức khỏe hệ thống (Real-time Telemetry)"
      subtitle="Đo lường CPU, RAM, Disk qua psutil và kiểm tra trực tiếp PostgreSQL, Redis, MinIO, ClamAV, Celery, OCR, AI."
    >
      <div className="mb-4 flex justify-end">
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Đo lại ngay
        </button>
      </div>

      {loading || !health ? (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang thu thập thông số máy chủ...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <div className="text-xs text-slate-500">CPU Sử dụng</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {health.host_metrics_available && health.cpu_percent !== null
                  ? `${health.cpu_percent}%`
                  : "Chưa khả dụng"}
              </div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">RAM Sử dụng</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {health.host_metrics_available && health.memory_percent !== null
                  ? `${health.memory_percent}%`
                  : "Chưa khả dụng"}
              </div>
              {health.memory_used_mb !== null && health.memory_total_mb !== null && (
                <div className="mt-1 text-xs text-slate-500">
                  {health.memory_used_mb} / {health.memory_total_mb} MB
                </div>
              )}
            </Card>
            <Card>
              <div className="text-xs text-slate-500">Ổ đĩa (Disk)</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {health.host_metrics_available && health.disk_percent !== null
                  ? `${health.disk_percent}%`
                  : "Chưa khả dụng"}
              </div>
              {health.disk_free_gb !== null && (
                <div className="mt-1 text-xs text-slate-500">Còn trống {health.disk_free_gb} GB</div>
              )}
            </Card>
          </div>

          <Card>
            <h2 className="mb-3 text-sm font-bold text-slate-900">Trạng thái thành phần hạ tầng & Worker</h2>
            <div className="space-y-2.5">
              {health.components.map((comp) => (
                <div
                  key={comp.name}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-4 py-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900">{comp.name}</div>
                    <div className="text-slate-600">{comp.detail}</div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      comp.status === "ok"
                        ? "bg-emerald-100 text-emerald-700"
                        : comp.status === "error"
                        ? "bg-red-100 text-red-700"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {comp.status}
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
