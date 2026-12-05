"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Download, History, Layers, Loader2, RefreshCw, Search } from "lucide-react";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { Card } from "@/components/ui/Card";
import { batchService, type BatchSummary } from "@/services/batchService";
import { pdfService } from "@/services/pdfService";
import type { HistoryItem } from "@/types";

export default function HistoryPage() {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const loadAll = async () => {
    setLoading(true);
    try {
      const [histRes, batchRes] = await Promise.all([
        pdfService.getHistory().catch(() => [] as HistoryItem[]),
        batchService.listBatches().catch(() => [] as BatchSummary[]),
      ]);
      setHistory(histRes);
      setBatches(batchRes);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const filtered = history.filter((item) => {
    const matchText =
      !search.trim() ||
      item.tool_slug.toLowerCase().includes(search.toLowerCase()) ||
      item.action_summary.toLowerCase().includes(search.toLowerCase()) ||
      (item.output_filename || "").toLowerCase().includes(search.toLowerCase());
    const matchStatus =
      statusFilter === "all" || item.status.toLowerCase() === statusFilter;
    return matchText && matchStatus;
  });

  return (
    <div className="min-h-screen bg-[#F5F7FA]">
      <Header />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
              <History className="h-6 w-6 text-[#1769D2]" />
              Lịch sử xử lý PDF & Batch
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Theo dõi toàn bộ tác vụ thuộc tài khoản hoặc phiên khách hiện tại.
            </p>
          </div>
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Làm mới
          </button>
        </div>

        <Card className="mt-6">
          <div className="mb-4 flex flex-wrap gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo tên tệp hoặc công cụ..."
                className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="completed">Hoàn thành</option>
              <option value="failed">Thất bại</option>
            </select>
          </div>

          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Đang tải lịch sử...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Chưa có tác vụ nào phù hợp.{" "}
              <Link href="/xu-ly-pdf" className="font-semibold text-[#1769D2] hover:underline">
                Thử xử lý ngay
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3">Thời gian</th>
                    <th className="py-2 pr-3">Công cụ</th>
                    <th className="py-2 pr-3">Mô tả</th>
                    <th className="py-2 pr-3">Trạng thái</th>
                    <th className="py-2 text-right">Tải về</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((row) => (
                    <tr key={row.id}>
                      <td className="py-3 pr-3 text-slate-500">
                        {new Date(row.created_at).toLocaleString("vi-VN")}
                      </td>
                      <td className="py-3 pr-3 font-semibold text-slate-800">{row.tool_slug}</td>
                      <td className="py-3 pr-3 text-slate-600">{row.action_summary}</td>
                      <td className="py-3 pr-3">
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                          {row.status}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        {row.download_url ? (
                          <a
                            href={pdfService.resolveDownloadUrl(row.download_url)}
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 font-semibold text-[#1769D2] hover:bg-blue-100"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Tải
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {batches.length > 0 && (
          <Card className="mt-6">
            <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900">
              <Layers className="h-4 w-4 text-[#1769D2]" />
              Lịch sử xử lý hàng loạt (Batch)
            </h2>
            <div className="space-y-2 text-xs">
              {batches.map((b) => (
                <div
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5"
                >
                  <div>
                    <span className="font-bold text-slate-800">{b.tool_slug}</span> •{" "}
                    <span className="text-slate-600">
                      {b.completed_files}/{b.total_files} tệp • {b.status}
                    </span>
                  </div>
                  <Link
                    href="/xu-ly-hang-loat"
                    className="font-semibold text-[#1769D2] hover:underline"
                  >
                    Mở trang Batch
                  </Link>
                </div>
              ))}
            </div>
          </Card>
        )}
      </main>
      <Footer />
    </div>
  );
}
