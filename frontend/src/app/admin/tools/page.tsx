"use client";

import React, { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { Card } from "@/components/ui/Card";
import { adminService, type AdminToolItem } from "@/services/adminService";

export default function AdminToolsPage() {
  const [tools, setTools] = useState<AdminToolItem[]>([]);
  const [edits, setEdits] = useState<Record<string, Partial<AdminToolItem>>>({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      setTools(await adminService.listTools());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const setDraft = (id: string, patch: Partial<AdminToolItem>) => {
    setEdits((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const handleSave = async (t: AdminToolItem) => {
    const draft = edits[t.id] || {};
    const updated = await adminService.updateTool(t.id, {
      name: draft.name ?? t.name,
      description: draft.description ?? t.description,
      status: draft.status ?? t.status,
      max_file_size_mb: draft.max_file_size_mb ?? t.max_file_size_mb,
      is_guest_allowed: draft.is_guest_allowed ?? t.is_guest_allowed,
    });
    setTools((prev) => prev.map((row) => (row.id === t.id ? updated : row)));
    setMsg(`Đã lưu thay đổi cho công cụ ${updated.name}.`);
  };

  const visible = tools.filter(
    (t) =>
      !filter.trim() ||
      t.name.toLowerCase().includes(filter.toLowerCase()) ||
      t.slug.toLowerCase().includes(filter.toLowerCase()) ||
      t.category_name.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <AdminShell
      title="Quản lý Công cụ Hệ thống"
      subtitle="Bật/tắt trạng thái, cập nhật tên hiển thị, mô tả, quyền khách và giới hạn dung lượng từng công cụ."
    >
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Lọc theo tên, slug hoặc danh mục..."
            className="w-full max-w-sm rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          {msg && <span className="text-xs font-semibold text-emerald-700">{msg}</span>}
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải danh mục công cụ...
          </div>
        ) : (
          <div className="space-y-3">
            {visible.map((t) => {
              const d = edits[t.id] || {};
              const statusVal = d.status ?? t.status;
              const guestVal = d.is_guest_allowed ?? t.is_guest_allowed;
              const maxMbVal = d.max_file_size_mb ?? t.max_file_size_mb;
              return (
                <div
                  key={t.id}
                  className="grid gap-3 rounded-xl border border-slate-200 p-3.5 text-xs md:grid-cols-12 md:items-center"
                >
                  <div className="md:col-span-4 space-y-1">
                    <div className="text-[11px] font-semibold text-slate-400">
                      #{t.tool_number} • {t.category_name} • {t.usage_count} lượt
                    </div>
                    <input
                      type="text"
                      value={d.name ?? t.name}
                      onChange={(e) => setDraft(t.id, { name: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-900"
                    />
                    <input
                      type="text"
                      value={d.description ?? t.description}
                      onChange={(e) => setDraft(t.id, { description: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[10px] text-slate-400">Trạng thái</label>
                    <select
                      value={statusVal}
                      onChange={(e) => setDraft(t.id, { status: e.target.value })}
                      className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5"
                    >
                      <option value="active">Đang bật (active)</option>
                      <option value="maintenance">Tạm bảo trì</option>
                      <option value="planned">Tạm tắt (planned)</option>
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[10px] text-slate-400">Giới hạn MB</label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={maxMbVal}
                      onChange={(e) => setDraft(t.id, { max_file_size_mb: Number(e.target.value) })}
                      className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5"
                    />
                  </div>
                  <div className="md:col-span-2 flex items-center gap-2 pt-3 md:pt-0">
                    <input
                      type="checkbox"
                      checked={guestVal}
                      onChange={(e) => setDraft(t.id, { is_guest_allowed: e.target.checked })}
                    />
                    <span>Cho phép khách</span>
                  </div>
                  <div className="md:col-span-2 text-right">
                    <button
                      type="button"
                      onClick={() => handleSave(t)}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#1769D2] px-3 py-1.5 font-semibold text-white hover:bg-[#1255AC]"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Lưu
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </AdminShell>
  );
}
