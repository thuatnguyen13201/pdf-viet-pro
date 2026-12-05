"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, MailCheck } from "lucide-react";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ApiClientError } from "@/services/apiClient";
import { authService } from "@/services/authService";

function VerifyEmailInner() {
  const searchParams = useSearchParams();
  const initialToken = searchParams.get("token") || "";

  const [token, setToken] = useState(initialToken);
  const [loading, setLoading] = useState(false);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!initialToken) return;
    setLoading(true);
    authService
      .verifyEmail(initialToken)
      .then((profile) => setVerifiedEmail(profile.email))
      .catch((err) =>
        setErrorMsg(
          err instanceof ApiClientError
            ? err.message
            : "Liên kết xác minh email không hợp lệ hoặc đã hết hạn."
        )
      )
      .finally(() => setLoading(false));
  }, [initialToken]);

  const handleManualVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (token.trim().length < 16) {
      setErrorMsg("Vui lòng nhập mã xác minh hợp lệ.");
      return;
    }
    setLoading(true);
    try {
      const profile = await authService.verifyEmail(token.trim());
      setVerifiedEmail(profile.email);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Xác minh thất bại.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <Card>
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#1769D2]">
            <MailCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-xl font-bold text-slate-900">Xác minh địa chỉ email</h1>
        </div>

        {loading && (
          <div className="mt-6 flex items-center justify-center gap-2 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" />
            Đang kiểm tra mã xác minh...
          </div>
        )}

        {verifiedEmail ? (
          <div className="mt-6 space-y-4 text-center">
            <div className="flex items-center justify-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              <span>Email {verifiedEmail} đã được xác minh thành công!</span>
            </div>
            <Link
              href="/ho-so"
              className="inline-block rounded-xl bg-[#1769D2] px-4 py-2 text-xs font-semibold text-white"
            >
              Đi tới Hồ sơ cá nhân
            </Link>
          </div>
        ) : (
          <form onSubmit={handleManualVerify} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Mã xác minh email</label>
              <input
                type="text"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Dán mã xác minh nhận được từ email..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-xs text-[#DC2626]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            <Button type="submit" disabled={loading} className="w-full">
              Xác minh ngay
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="min-h-screen bg-[#F5F7FA]">
      <Header />
      <Suspense fallback={<div className="py-16 text-center text-sm text-slate-500">Đang tải...</div>}>
        <VerifyEmailInner />
      </Suspense>
      <Footer />
    </div>
  );
}
