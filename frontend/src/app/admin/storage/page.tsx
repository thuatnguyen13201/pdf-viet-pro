"use client";

import React, { useEffect, useState } from "react";
import { Loader2, RefreshCw, Trash2 } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { Card } from "@/components/ui/Card";
import { adminService, type AdminStorage } from "@/services/adminService";

function fmtMB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function AdminStoragePage() {
  const [data, setData] = useState<AdminStorage | null>(null);
  const [loading, setLoading] = useState(true);
  const [cleaning, setCleaning] = useState(false);
  const [cleanupSummary, setCleanupSummary] = useState<Record<string, number> | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setData(await adminService.getStorage());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCleanup = async () => {
    setCleaning(true);
    try {
      const res = await adminService.runCleanup();
      setCleanupSummary(res);
      await load();
    } finally {
      setCleaning(false);
    }
  };

  return (
    <AdminShell
      title="Quản lý Lưu trữ & TTL MinIO"
      subtitle="Theo dõi dung lượng file gốc, file kết quả, tệp hết hạn và kích hoạt dọn dẹp có kiểm soát."
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Làm mới
        </button>
        <button
          type="button"
          disabled={cleaning}
          onClick={handleCleanup}
          className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
        >
          {cleaning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
          Dọn dẹp tệp hết hạn ngay
        </button>
      </div>

      {cleanupSummary && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
          Đã quét <strong>{cleanupSummary.scanned}</strong> tệp hết hạn • Đã xóa vật lý{" "}
          <strong>{cleanupSummary.deleted}</strong> tệp • Bỏ qua job đang chạy:{" "}
          <strong>{cleanupSummary.skipped_active}</strong> • Thất bại:{" "}
          <strong>{cleanupSummary.failed}</strong>
        </div>
      )}

      {loading || !data ? (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang đo dung lượng MinIO và DB...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <div className="text-xs text-slate-500">Tổng dung lượng DB</div>
              <div className="mt-1 text-xl font-bold text-slate-900">{fmtMB(data.total_storage_bytes)}</div>
              <div className="mt-1 text-xs text-slate-500">{data.active_files_count} tệp chưa xóa</div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">File gốc / Kết quả</div>
              <div className="mt-1 text-sm font-bold text-slate-800">
                Gốc: {fmtMB(data.source_files_bytes)}
              </div>
              <div className="text-sm font-bold text-[#1769D2]">
                Kết quả: {fmtMB(data.output_files_bytes)}
              </div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">Hết hạn & Hàng đợi xóa</div>
              <div className="mt-1 text-xl font-bold text-amber-700">{data.expired_files_count} hết hạn</div>
              <div className="mt-1 text-xs text-slate-500">
                Chờ xóa: {data.pending_deletion_count} • Lỗi xóa: {data.failed_deletion_count}
              </div>
            </Card>
            <Card>
              <div className="text-xs text-slate-500">MinIO Bucket thực tế</div>
              <div className="mt-1 text-xl font-bold text-slate-900">{data.minio_object_count} objects</div>
              <div className="mt-1 text-xs text-emerald-700">
                {fmtMB(data.minio_total_bytes)} ({data.minio_status})
              </div>
            </Card>
          </div>

          <Card>
            <h2 className="mb-3 text-sm font-bold text-slate-900">Thống kê lưu trữ theo ngày</h2>
            {data.daily_stats.length === 0 ? (
              <p className="text-xs text-slate-400">Chưa có tệp nào được ghi nhận.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">Ngày</th>
                      <th className="py-2 pr-3">Số tệp</th>
                      <th className="py-2">Dung lượng</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.daily_stats.map((d) => (
                      <tr key={d.date}>
                        <td className="py-2 pr-3 font-medium">{d.date}</td>
                        <td className="py-2 pr-3">{d.file_count}</td>
                        <td className="py-2">{fmtMB(d.total_bytes)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </AdminShell>
  );
}
