"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, FileText, Info, Loader2 } from "lucide-react";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useSessionState } from "@/hooks/useGuestSession";
import { ApiClientError } from "@/services/apiClient";
import { authService } from "@/services/authService";
import { loginSchema } from "@/validators/auth";

function safeInternalPath(raw: string | null): string {
  if (!raw) return "/";
  const v = raw.trim();
  if (!v.startsWith("/") || v.startsWith("//") || v.includes("://") || v.includes("@")) {
    return "/";
  }
  return v;
}

const OAUTH_ERROR_VIETNAMESE: Record<string, string> = {
  GOOGLE_CALLBACK_ERROR: "Google không thể hoàn tất xác thực. Vui lòng thử lại.",
  INVALID_OAUTH_CALLBACK: "Thiếu mã xác thực hoặc trạng thái từ Google. Vui lòng thử đăng nhập lại.",
  INVALID_OAUTH_STATE: "Trạng thái xác thực (state) không hợp lệ hoặc phiên đăng nhập đã hết hạn.",
  OAUTH_STATE_EXPIRED: "Phiên xác thực Google đã hết hạn. Vui lòng nhấn Đăng nhập Google lại.",
  GOOGLE_EMAIL_UNVERIFIED: "Email Google của bạn chưa được Google xác minh.",
  ACCOUNT_DISABLED: "Tài khoản này đang bị tạm khóa. Vui lòng liên hệ quản trị viên.",
  GOOGLE_TOKEN_EXCHANGE_FAILED: "Không thể xác minh mã ủy quyền với Google. Vui lòng thử lại.",
  GOOGLE_REDIRECT_URI_MISMATCH: "Redirect URI chưa khớp với Google Cloud Console. Vui lòng kiểm tra cấu hình máy chủ.",
  GOOGLE_INVALID_ID_TOKEN: "Chữ ký danh tính Google không hợp lệ.",
  OAUTH_PROVIDER_CONFLICT: "Email này đã liên kết với phương thức xác thực khác.",
};

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeInternalPath(searchParams.get("next"));
  const noticeParam = searchParams.get("notice");
  const oauthErrorParam = searchParams.get("oauth_error");
  const { setUser, refreshSession } = useSessionState();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("pdfviet_remembered_email");
      if (saved) setEmail(saved);
    }
    if (noticeParam === "google_cancelled") {
      setInfoMsg("Bạn đã hủy thao tác đăng nhập bằng Google.");
    }
    if (oauthErrorParam) {
      setErrorMsg(
        OAUTH_ERROR_VIETNAMESE[oauthErrorParam] ||
          "Đăng nhập Google không thành công. Vui lòng thử lại."
      );
    }
  }, [noticeParam, oauthErrorParam]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || "Thông tin đăng nhập chưa hợp lệ.");
      return;
    }

    setLoading(true);
    try {
      const authData = await authService.login({ ...parsed.data, remember_me: rememberMe });
      if (typeof window !== "undefined") {
        if (rememberMe) {
          localStorage.setItem("pdfviet_remembered_email", parsed.data.email);
        } else {
          localStorage.removeItem("pdfviet_remembered_email");
        }
      }
      setUser(authData.user);
      await refreshSession();
      router.push(nextPath);
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : "Đăng nhập thất bại. Vui lòng thử lại."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card>
        {/* 1. Logo PDF VIỆT */}
        <div className="text-center">
          <div className="mx-auto inline-flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1769D2] text-white shadow-sm">
              <FileText className="h-5 w-5" />
            </div>
            <span className="text-xl font-bold tracking-tight text-slate-900">
              PDF <span className="text-[#1769D2]">VIỆT</span>
            </span>
          </div>

          {/* 2. Tiêu đề */}
          <h1 className="mt-4 text-xl font-bold text-slate-900">Chào mừng bạn quay trở lại</h1>
          <p className="mt-1 text-xs text-slate-500">
            Đăng nhập để đồng bộ tài liệu, lịch sử xử lý và trợ lý AI PDF.
          </p>
        </div>

        {/* 3. Nút Tiếp tục với Google */}
        <div className="mt-6">
          <GoogleSignInButton
            nextPath={nextPath}
            disabled={loading}
            onError={(msg) => {
              setInfoMsg(null);
              setErrorMsg(msg);
            }}
          />
        </div>

        {/* 4. Đường phân cách HOẶC */}
        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            HOẶC
          </span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        {/* 5. Đăng nhập bằng email */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Đăng nhập bằng email
          </p>

          {/* 6. Ô nhập email */}
          <div>
            <label className="block text-sm font-medium text-slate-700">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ban@congty.vn"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-[#1769D2] focus:outline-none"
            />
          </div>

          {/* 7. Ô nhập mật khẩu */}
          <div>
            <label className="block text-sm font-medium text-slate-700">Mật khẩu</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-[#1769D2] focus:outline-none"
            />
          </div>

          {/* 8. Ghi nhớ đăng nhập & 9. Quên mật khẩu */}
          <div className="flex items-center justify-between text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2 text-slate-600">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-slate-300 text-[#1769D2] focus:ring-[#1769D2]"
              />
              <span>Ghi nhớ đăng nhập</span>
            </label>
            <Link href="/quen-mat-khau" className="font-semibold text-[#1769D2] hover:underline">
              Quên mật khẩu?
            </Link>
          </div>

          {infoMsg && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{infoMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-xs text-[#DC2626]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* 10. Nút Đăng nhập */}
          <Button type="submit" disabled={loading} className="w-full">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Đăng nhập
          </Button>
        </form>

        {/* 11. Liên kết đăng ký tài khoản */}
        <p className="mt-5 text-center text-xs text-slate-500">
          Chưa có tài khoản?{" "}
          <Link href="/register" className="font-semibold text-[#1769D2] hover:underline">
            Đăng ký tài khoản miễn phí
          </Link>
        </p>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="py-16 text-center text-sm text-slate-500">Đang tải...</div>}>
      <LoginFormInner />
    </Suspense>
  );
}
