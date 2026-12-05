import type { ApiEnvelope } from "@/types";

export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    const port = window.location.port;
    if (port === "" || port === "80" || port === "443") {
      return "/api/v1";
    }
    return `${window.location.protocol}//${window.location.hostname}:8000/api/v1`;
  }
  return process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000/api/v1";
}

export class ApiClientError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = "API_ERROR", status = 500) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

async function ensureCsrfToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const existing = readCookie("pdfviet_csrf_token");
  if (existing) return existing;
  try {
    const resp = await fetch(`${getApiBaseUrl()}/auth/csrf`, {
      method: "GET",
      credentials: "include",
    });
    const json = (await resp.json().catch(() => null)) as ApiEnvelope<{ csrf_token: string }> | null;
    return readCookie("pdfviet_csrf_token") || json?.data?.csrf_token || null;
  } catch {
    return null;
  }
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = path.startsWith("/ai/") ? 90000 : 25000
): Promise<T> {
  const guestToken =
    typeof window !== "undefined" ? localStorage.getItem("pdfviet_guest_token") : null;
  const accessToken =
    typeof window !== "undefined" ? localStorage.getItem("pdfviet_access_token") : null;

  const method = (init.method || "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (guestToken && !headers.has("X-Guest-Token")) {
    headers.set("X-Guest-Token", guestToken);
  }
  if (accessToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(method) && !headers.has("X-CSRF-Token")) {
    const csrf = await ensureCsrfToken();
    if (csrf) {
      headers.set("X-CSRF-Token", csrf);
    }
  }

  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      ...init,
      headers,
      credentials: "include",
      signal: init.signal ?? controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiClientError(
        "Yêu cầu xử lý quá thời gian chờ. Vui lòng thử lại.",
        "REQUEST_TIMEOUT",
        408
      );
    }
    throw new ApiClientError(
      "Không thể kết nối tới máy chủ Backend. Vui lòng tải lại trang (Ctrl+F5) và thử lại.",
      "NETWORK_ERROR",
      0
    );
  } finally {
    clearTimeout(timerId);
  }

  const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!response.ok || (payload && payload.success === false)) {
    const errMsg =
      payload?.error?.message ||
      "Không thể kết nối máy chủ hoặc yêu cầu không hợp lệ.";
    const errCode = payload?.error?.code || `HTTP_${response.status}`;
    throw new ApiClientError(errMsg, errCode, response.status);
  }

  if (payload && "data" in payload) {
    return payload.data as T;
  }
  return payload as unknown as T;
}
