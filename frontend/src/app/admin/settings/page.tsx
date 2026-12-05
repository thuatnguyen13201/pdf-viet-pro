"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Save } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { adminService, type AdminSettings } from "@/services/adminService";

export default function AdminSettingsPage() {
  const [form, setForm] = useState<AdminSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    adminService
      .getSettings()
      .then(setForm)
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setSavedMsg(null);
    try {
      const updated = await adminService.updateSettings({
        max_upload_size_mb: form.max_upload_size_mb,
        batch_max_files: form.batch_max_files,
        guest_file_ttl_hours: form.guest_file_ttl_hours,
        member_file_ttl_hours: form.member_file_ttl_hours,
        batch_task_concurrency: form.batch_task_concurrency,
        ocr_default_lang: form.ocr_default_lang,
        ocr_default_dpi: form.ocr_default_dpi,
        ai_enabled: form.ai_enabled,
        ai_daily_quota: form.ai_daily_quota,
        maintenance_mode: form.maintenance_mode,
        announcement_banner: form.announcement_banner,
      });
      setForm(updated);
      setSavedMsg("Đã lưu cấu hình hệ thống vào PostgreSQL và ghi nhật ký Audit Log.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell
      title="Cấu hình hệ thống"
      subtitle="Quản lý giới hạn tải lên, TTL, OCR, AI và bảo trì. Mọi khóa bí mật (API key) chỉ hiển thị dạng che mờ."
    >
      {loading || !form ? (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang tải cấu hình...
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          <Card className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Giới hạn upload (MB)</label>
              <input
                type="number"
                value={form.max_upload_size_mb}
                onChange={(e) => setForm({ ...form, max_upload_size_mb: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Số tệp tối đa mỗi Batch</label>
              <input
                type="number"
                value={form.batch_max_files}
                onChange={(e) => setForm({ ...form, batch_max_files: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Thời hạn lưu tệp Khách (giờ)</label>
              <input
                type="number"
                value={form.guest_file_ttl_hours}
                onChange={(e) => setForm({ ...form, guest_file_ttl_hours: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Thời hạn lưu tệp Thành viên (giờ)</label>
              <input
                type="number"
                value={form.member_file_ttl_hours}
                onChange={(e) => setForm({ ...form, member_file_ttl_hours: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Số task Celery đồng thời</label>
              <input
                type="number"
                value={form.batch_task_concurrency}
                onChange={(e) => setForm({ ...form, batch_task_concurrency: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Hạn mức AI mỗi ngày</label>
              <input
                type="number"
                value={form.ai_daily_quota}
                onChange={(e) => setForm({ ...form, ai_daily_quota: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Ngôn ngữ OCR mặc định</label>
              <input
                type="text"
                value={form.ocr_default_lang}
                onChange={(e) => setForm({ ...form, ocr_default_lang: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">DPI OCR mặc định</label>
              <input
                type="number"
                value={form.ocr_default_dpi}
                onChange={(e) => setForm({ ...form, ocr_default_dpi: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">Thông báo toàn hệ thống (Banner)</label>
              <input
                type="text"
                value={form.announcement_banner}
                onChange={(e) => setForm({ ...form, announcement_banner: e.target.value })}
                placeholder="Để trống nếu không hiển thị thông báo"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={form.ai_enabled}
                onChange={(e) => setForm({ ...form, ai_enabled: e.target.checked })}
              />
              Kích hoạt Gemini AI PDF
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-red-700">
              <input
                type="checkbox"
                checked={form.maintenance_mode}
                onChange={(e) => setForm({ ...form, maintenance_mode: e.target.checked })}
              />
              Bật chế độ bảo trì hệ thống
            </div>
          </Card>

          <Card className="grid gap-3 text-xs sm:grid-cols-2">
            <div>
              <span className="text-slate-500">Gemini API Key (che bảo mật): </span>
              <strong className="font-mono text-slate-900">{form.gemini_api_key_masked}</strong>
            </div>
            <div>
              <span className="text-slate-500">Trạng thái SMTP gửi email: </span>
              <strong className="text-slate-900">
                {form.smtp_configured ? "Đã cấu hình SMTP" : "Chưa cấu hình SMTP"}
              </strong>
            </div>
          </Card>

          {savedMsg && (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              <span>{savedMsg}</span>
            </div>
          )}

          <Button type="submit" disabled={saving}>
            <Save className="h-4 w-4" />
            Lưu cấu hình hệ thống
          </Button>
        </form>
      )}
    </AdminShell>
  );
}
