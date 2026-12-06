"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, FileText, Loader2 } from "lucide-react";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useSessionState } from "@/hooks/useGuestSession";
import { ApiClientError } from "@/services/apiClient";
import { authService } from "@/services/authService";
import { registerSchema } from "@/validators/auth";

export default function RegisterPage() {
  const router = useRouter();
  const { setUser, refreshSession } = useSessionState();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const parsed = registerSchema.safeParse({
      full_name: fullName,
      email,
      password,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || "Thông tin đăng ký chưa hợp lệ.");
      return;
    }

    setLoading(true);
    try {
      const authData = await authService.register(parsed.data);
      setUser(authData.user);
      await refreshSession();
      router.push("/");
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : "Đăng ký thất bại. Vui lòng thử lại."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card>
        <div className="text-center">
          <div className="mx-auto inline-flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1769D2] text-white shadow-sm">
              <FileText className="h-5 w-5" />
            </div>
            <span className="text-xl font-bold tracking-tight text-slate-900">
              PDF <span className="text-[#1769D2]">VIỆT</span>
            </span>
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900">Tạo tài khoản mới</h1>
          <p className="mt-1 text-xs text-slate-500">
            Đăng ký nhanh bằng Google hoặc email cá nhân. Mật khẩu mã hóa Argon2id.
          </p>
        </div>

        <div className="mt-6">
          <GoogleSignInButton
            nextPath="/"
            disabled={loading}
            onError={(msg) => setErrorMsg(msg)}
          />
        </div>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            HOẶC
          </span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Đăng ký bằng email
          </p>

          <div>
            <label className="block text-sm font-medium text-slate-700">Họ và tên</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nguyễn Văn An"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-[#1769D2] focus:outline-none"
            />
          </div>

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

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Mật khẩu (tối thiểu 8 ký tự)
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-[#1769D2] focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-xs text-[#DC2626]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Tạo tài khoản
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-500">
          Đã có tài khoản?{" "}
          <Link href="/login" className="font-semibold text-[#1769D2] hover:underline">
            Đăng nhập ngay
          </Link>
        </p>
      </Card>
    </div>
  );
}
