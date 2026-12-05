import { apiRequest, getApiBaseUrl } from "@/services/apiClient";

export interface BatchItem {
  job_id: string;
  source_file_id: string | null;
  source_filename: string;
  input_size_bytes: number;
  status: string;
  progress_percent: number;
  retry_count: number;
  error_message: string | null;
  output_file_id: string | null;
  output_filename: string | null;
  output_size_bytes: number | null;
  download_url: string | null;
  started_at: string | null;
  completed_at: string | null;
}

export interface BatchDetail {
  id: string;
  tool_slug: string;
  status: string;
  options: Record<string, unknown>;
  total_files: number;
  completed_files: number;
  failed_files: number;
  cancelled_files: number;
  overall_progress_percent: number;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  expires_at: string;
  zip_download_url: string | null;
  items: BatchItem[];
}

export interface BatchProgress {
  batch_id: string;
  status: string;
  total_files: number;
  pending: number;
  queued: number;
  processing: number;
  completed: number;
  failed: number;
  cancelled: number;
  expired: number;
  overall_progress_percent: number;
  is_finished: boolean;
}

export interface BatchSummary {
  id: string;
  tool_slug: string;
  status: string;
  total_files: number;
  completed_files: number;
  failed_files: number;
  cancelled_files: number;
  overall_progress_percent: number;
  created_at: string;
  completed_at: string | null;
  expires_at: string;
}

export function resolveBackendUrl(path: string): string {
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const base = getApiBaseUrl(); // e.g. /api/v1 or http://localhost:8000/api/v1
  if (path.startsWith("/api/v1")) {
    return `${base}${path.slice("/api/v1".length)}`;
  }
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export const batchService = {
  async createBatch(
    toolSlug: string,
    files: File[],
    options: Record<string, unknown>,
    idempotencyKey?: string
  ): Promise<BatchDetail> {
    const formData = new FormData();
    formData.append("tool_slug", toolSlug);
    formData.append("options_json", JSON.stringify(options || {}));
    files.forEach((f) => formData.append("files", f));
    const headers: Record<string, string> = {};
    if (idempotencyKey) {
      headers["Idempotency-Key"] = idempotencyKey;
    }
    return apiRequest<BatchDetail>(
      "/batch",
      { method: "POST", body: formData, headers },
      60000
    );
  },

  async startBatch(batchId: string): Promise<BatchDetail> {
    return apiRequest<BatchDetail>(`/batch/${batchId}/start`, { method: "POST" });
  },

  async listBatches(): Promise<BatchSummary[]> {
    return apiRequest<BatchSummary[]>("/batch");
  },

  async getBatch(batchId: string): Promise<BatchDetail> {
    return apiRequest<BatchDetail>(`/batch/${batchId}`);
  },

  async getProgress(batchId: string): Promise<BatchProgress> {
    return apiRequest<BatchProgress>(`/batch/${batchId}/progress`);
  },

  async cancelBatch(batchId: string): Promise<BatchDetail> {
    return apiRequest<BatchDetail>(`/batch/${batchId}/cancel`, { method: "POST" });
  },

  async retryBatch(batchId: string): Promise<BatchDetail> {
    return apiRequest<BatchDetail>(`/batch/${batchId}/retry`, { method: "POST" });
  },

  async deleteBatch(batchId: string): Promise<void> {
    await apiRequest<{ message: string }>(`/batch/${batchId}`, { method: "DELETE" });
  },

  async downloadZip(batchId: string, filename = `pdfviet_batch_${batchId.slice(0, 8)}.zip`): Promise<void> {
    const guestToken =
      typeof window !== "undefined" ? localStorage.getItem("pdfviet_guest_token") : null;
    const accessToken =
      typeof window !== "undefined" ? localStorage.getItem("pdfviet_access_token") : null;
    const headers = new Headers();
    if (guestToken) headers.set("X-Guest-Token", guestToken);
    if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);

    const resp = await fetch(`${getApiBaseUrl()}/batch/${batchId}/download`, {
      method: "GET",
      headers,
      credentials: "include",
    });
    if (!resp.ok) {
      throw new Error("Không thể tải gói ZIP kết quả.");
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
