"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ApiClientError } from "@/services/apiClient";
import { authService } from "@/services/authService";

function ForgotResetInner() {
  const searchParams = useSearchParams();
  const tokenFromUrl = searchParams.get("token") || "";

  const [email, setEmail] = useState("");
  const [token, setToken] = useState(tokenFromUrl);
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isResetMode = Boolean(tokenFromUrl || token.trim().length > 0 && newPassword.length > 0);

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setMessage(null);
    if (!email.trim()) {
      setErrorMsg("Vui lòng nhập email tài khoản.");
      return;
    }
    setLoading(true);
    try {
      await authService.forgotPassword(email.trim());
      setMessage(
        "Nếu email tồn tại trong hệ thống, liên kết đặt lại mật khẩu đã được gửi qua email."
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Không thể gửi yêu cầu.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setMessage(null);
    if (token.trim().length < 16 || newPassword.length < 8) {
      setErrorMsg("Token không hợp lệ hoặc mật khẩu mới chưa đủ 8 ký tự.");
      return;
    }
    setLoading(true);
    try {
      await authService.resetPassword(token.trim(), newPassword);
      setMessage("Đã đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.");
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Đặt lại mật khẩu thất bại.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <Card>
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#1769D2]">
            <KeyRound className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-xl font-bold text-slate-900">
            {tokenFromUrl ? "Đặt lại mật khẩu mới" : "Quên mật khẩu"}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {tokenFromUrl
              ? "Nhập mật khẩu mới tối thiểu 8 ký tự để khôi phục quyền truy cập."
              : "Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu một lần."}
          </p>
        </div>

        {tokenFromUrl ? (
          <form onSubmit={handleResetPassword} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Mã xác thực (Token)</label>
              <input
                type="text"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Mật khẩu mới</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Tối thiểu 8 ký tự"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              />
            </div>
            <Button type="submit" disabled={loading || isResetMode === false} className="w-full">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Xác nhận đổi mật khẩu
            </Button>
          </form>
        ) : (
          <form onSubmit={handleRequestReset} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Email tài khoản</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ban@congty.vn"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              />
            </div>
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Gửi hướng dẫn đặt lại mật khẩu
            </Button>
          </form>
        )}

        {message && (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-700">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-xs text-[#DC2626]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <p className="mt-5 text-center text-xs text-slate-500">
          <Link href="/login" className="font-semibold text-[#1769D2] hover:underline">
            Quay lại trang đăng nhập
          </Link>
        </p>
      </Card>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <div className="min-h-screen bg-[#F5F7FA]">
      <Header />
      <Suspense fallback={<div className="py-16 text-center text-sm text-slate-500">Đang tải...</div>}>
        <ForgotResetInner />
      </Suspense>
      <Footer />
    </div>
  );
}
