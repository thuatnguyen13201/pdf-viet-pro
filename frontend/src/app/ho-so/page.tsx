"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  History,
  KeyRound,
  Layers,
  Loader2,
  MailCheck,
  ShieldCheck,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useSessionState } from "@/hooks/useGuestSession";
import { ApiClientError } from "@/services/apiClient";
import { authService, type UserProfileDetail } from "@/services/authService";

export default function UserProfilePage() {
  const { setUser, refreshSession } = useSessionState();
  const [profile, setProfile] = useState<UserProfileDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    authService
      .getProfileDetail()
      .then((data) => {
        setProfile(data);
        setFullName(data.full_name);
      })
      .catch(() => setProfile(null))
      .finally(() => setLoading(false));
  }, []);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    setSaving(true);
    try {
      const updated = await authService.updateProfile(fullName);
      setProfile(updated);
      setUser(updated);
      await refreshSession();
      setStatusMsg("Đã cập nhật tên hiển thị thành công.");
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Cập nhật thất bại.");
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    setSaving(true);
    try {
      await authService.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setStatusMsg("Đã đổi mật khẩu thành công. Các phiên đăng nhập cũ đã được thu hồi.");
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Đổi mật khẩu thất bại.");
    } finally {
      setSaving(false);
    }
  };

  const handleResendVerify = async () => {
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await authService.resendVerification();
      setStatusMsg("Đã gửi lại email xác minh tài khoản.");
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Không thể gửi lại email.");
    }
  };

  return (
    <div className="bg-[#F5F7FA]">
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-bold text-slate-900">Hồ sơ tài khoản</h1>

        {loading ? (
          <div className="mt-8 flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang tải thông tin tài khoản...
          </div>
        ) : !profile ? (
          <Card className="mt-6 text-center">
            <p className="text-sm text-slate-600">Vui lòng đăng nhập để quản lý hồ sơ cá nhân.</p>
            <Link
              href="/login"
              className="mt-4 inline-block rounded-xl bg-[#1769D2] px-5 py-2 text-sm font-semibold text-white"
            >
              Đăng nhập
            </Link>
          </Card>
        ) : (
          <div className="mt-6 space-y-6">
            {!profile.is_verified && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <span>Email tài khoản chưa được xác minh. Hãy xác minh để tăng độ bảo mật.</span>
                <button
                  type="button"
                  onClick={handleResendVerify}
                  className="rounded-xl bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
                >
                  Gửi lại email xác minh
                </button>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
              <Card>
                <div className="text-xs text-slate-500">Số tác vụ đã chạy</div>
                <div className="mt-1 text-2xl font-bold text-slate-900">{profile.total_jobs}</div>
              </Card>
              <Card>
                <div className="text-xs text-slate-500">Số tệp đang lưu trữ</div>
                <div className="mt-1 text-2xl font-bold text-slate-900">{profile.total_files}</div>
              </Card>
              <Card>
                <div className="text-xs text-slate-500">Dung lượng đã dùng</div>
                <div className="mt-1 text-2xl font-bold text-[#1769D2]">
                  {(profile.storage_used_bytes / (1024 * 1024)).toFixed(2)} MB
                </div>
              </Card>
            </div>

            {statusMsg && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                <span>{statusMsg}</span>
              </div>
            )}
            {errorMsg && (
              <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-xs text-red-700">
                <AlertCircle className="h-4 w-4" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <User className="h-4 w-4 text-[#1769D2]" />
                  Thông tin cá nhân
                </h2>
                <form onSubmit={handleUpdateProfile} className="mt-4 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Email</label>
                    <div className="mt-1 flex items-center justify-between rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700">
                      <span>{profile.email}</span>
                      {profile.is_verified && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <MailCheck className="h-3.5 w-3.5" /> Đã xác minh
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Họ và tên</label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="text-xs text-slate-500">
                    Vai trò: <strong>{profile.roles.join(", ")}</strong>
                  </div>
                  <Button type="submit" disabled={saving}>
                    Lưu thay đổi
                  </Button>
                </form>
              </Card>

              <Card>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <KeyRound className="h-4 w-4 text-[#1769D2]" />
                  Đổi mật khẩu
                </h2>
                <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Mật khẩu hiện tại</label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">Mật khẩu mới</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Tối thiểu 8 ký tự"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <Button type="submit" disabled={saving}>
                    Cập nhật mật khẩu
                  </Button>
                </form>
              </Card>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href="/lich-su"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <History className="h-4 w-4 text-[#1769D2]" />
                Xem lịch sử xử lý
              </Link>
              <Link
                href="/xu-ly-hang-loat"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Layers className="h-4 w-4 text-[#1769D2]" />
                Xử lý hàng loạt
              </Link>
              {profile.roles.includes("admin") && (
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Mở trang Quản trị
                </Link>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
