"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Info, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useSessionState } from "@/hooks/useGuestSession";
import { ApiClientError } from "@/services/apiClient";
import { authService } from "@/services/authService";

function safeNext(raw?: string | null): string {
  if (!raw) return "/";
  const val = raw.trim();
  if (
    !val.startsWith("/") ||
    val.startsWith("//") ||
    val.includes("://") ||
    val.includes("@") ||
    val.startsWith("/auth/google/callback")
  ) {
    return "/";
  }
  return val;
}

function GoogleCallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setUser, refreshSession } = useSessionState();
  const executedRef = useRef(false);

  const [status, setStatus] = useState<"loading" | "cancelled" | "error" | "success">("loading");
  const [message, setMessage] = useState("Đang xác thực tài khoản Google của bạn...");

  useEffect(() => {
    if (executedRef.current) return;
    executedRef.current = true;

    const oauthError = searchParams.get("error");
    const code = searchParams.get("code");
    const state = searchParams.get("state");

    if (oauthError === "access_denied") {
      setStatus("cancelled");
      setMessage("Bạn đã hủy thao tác đăng nhập bằng Google.");
      return;
    }

    if (oauthError) {
      setStatus("error");
      setMessage("Google không thể hoàn tất xác thực. Vui lòng thử đăng nhập lại.");
      return;
    }

    if (!code || !state) {
      // Trường hợp tải lại URL callback khi đã có phiên hợp lệ -> chuyển thẳng về trang chính
      authService
        .getMe()
        .then((me) => {
          setUser(me);
          router.replace("/");
        })
        .catch(() => {
          setStatus("error");
          setMessage("Thiếu mã xác thực từ Google. Vui lòng thử đăng nhập lại.");
        });
      return;
    }

    authService
      .completeGoogleOAuth(code, state)
      .then(async (res) => {
        setUser(res.user);
        await refreshSession();
        setStatus("success");
        setMessage("Đăng nhập Google thành công! Đang chuyển hướng...");
        router.replace(safeNext(res.next_path));
        router.refresh();
      })
      .catch(async (err) => {
        // Nếu người dùng nhấn F5 sau khi callback đã xử lý thành công -> kiểm tra phiên hiện tại
        if (err instanceof ApiClientError && err.code === "OAUTH_CALLBACK_ALREADY_PROCESSED") {
          try {
            const me = await authService.getMe();
            setUser(me);
            router.replace("/");
            return;
          } catch {
            // Tiếp tục báo lỗi thân thiện
          }
        }
        setStatus("error");
        setMessage(
          err instanceof ApiClientError
            ? err.message
            : "Xác thực Google thất bại. Vui lòng thử lại."
        );
      });
  }, [searchParams, router, setUser, refreshSession]);

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <Card className="text-center">
        {status === "loading" && (
          <div className="space-y-3 py-4">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#1769D2]" />
            <h1 className="text-base font-bold text-slate-900">Đang xác thực Google</h1>
            <p className="text-xs text-slate-500">{message}</p>
          </div>
        )}

        {status === "success" && (
          <div className="space-y-3 py-4">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
            <h1 className="text-base font-bold text-slate-900">Thành công</h1>
            <p className="text-xs text-slate-600">{message}</p>
          </div>
        )}

        {status === "cancelled" && (
          <div className="space-y-4 py-4">
            <Info className="mx-auto h-8 w-8 text-amber-600" />
            <h1 className="text-base font-bold text-slate-900">Đã hủy đăng nhập</h1>
            <p className="text-xs text-slate-600">{message}</p>
            <Link
              href="/login?notice=google_cancelled"
              className="inline-block rounded-xl bg-[#1769D2] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1255AC]"
            >
              Quay lại trang đăng nhập
            </Link>
          </div>
        )}

        {status === "error" && (
          <div className="space-y-4 py-4">
            <AlertCircle className="mx-auto h-8 w-8 text-red-600" />
            <h1 className="text-base font-bold text-slate-900">Không thể hoàn tất đăng nhập</h1>
            <p className="text-xs text-red-700">{message}</p>
            <Link
              href="/login"
              className="inline-block rounded-xl bg-[#1769D2] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1255AC]"
            >
              Thử lại từ trang đăng nhập
            </Link>
          </div>
        )}
      </Card>
    </div>
  );
}

export default function GoogleCallbackPage() {
  return (
    <Suspense fallback={<div className="py-16 text-center text-sm text-slate-500">Đang xử lý...</div>}>
      <GoogleCallbackInner />
    </Suspense>
  );
}
