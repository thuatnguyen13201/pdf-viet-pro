import { apiRequest } from "@/services/apiClient";

export interface AdminDashboard {
  total_users: number;
  new_users_7d: number;
  total_files: number;
  total_storage_bytes: number;
  total_jobs: number;
  completed_jobs: number;
  failed_jobs: number;
  ai_usage_count: number;
  active_batches: number;
  worker_status: string;
  database_status: string;
  redis_status: string;
  minio_object_count: number;
  minio_total_bytes: number;
}

export interface AdminUserItem {
  id: string;
  email: string;
  full_name: string;
  roles: string[];
  is_active: boolean;
  is_verified: boolean;
  created_at: string;
  last_login_at: string | null;
  total_jobs: number;
  storage_used_bytes: number;
}

export interface AdminUserDetail extends AdminUserItem {
  recent_jobs: Array<{ id: string; tool_slug: string; status: string; created_at: string }>;
  recent_audits: Array<{ id: string; action: string; resource_type: string; created_at: string }>;
}

export interface AdminToolItem {
  id: string;
  tool_number: number;
  slug: string;
  name: string;
  description: string;
  category_name: string;
  status: string;
  is_guest_allowed: boolean;
  max_file_size_mb: number;
  is_popular: boolean;
  usage_count: number;
}

export interface AdminJobItem {
  id: string;
  tool_slug: string;
  status: string;
  progress_percent: number;
  owner_label: string;
  source_filename: string | null;
  error_message: string | null;
  duration_seconds: number | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export interface AdminStorage {
  total_storage_bytes: number;
  source_files_bytes: number;
  output_files_bytes: number;
  active_files_count: number;
  expired_files_count: number;
  pending_deletion_count: number;
  failed_deletion_count: number;
  minio_object_count: number;
  minio_total_bytes: number;
  minio_status: string;
  daily_stats: Array<{ date: string; file_count: number; total_bytes: number }>;
}

export interface AdminSettings {
  max_upload_size_mb: number;
  batch_max_files: number;
  guest_file_ttl_hours: number;
  member_file_ttl_hours: number;
  batch_task_concurrency: number;
  ocr_default_lang: string;
  ocr_default_dpi: number;
  ai_enabled: boolean;
  ai_daily_quota: number;
  maintenance_mode: boolean;
  announcement_banner: string;
  gemini_api_key_masked: string;
  smtp_configured: boolean;
}

export interface AdminAuditLog {
  id: string;
  actor_user_id: string | null;
  actor_email: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  ip_address: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface AdminSystemHealth {
  timestamp_utc: string;
  host_metrics_available: boolean;
  cpu_percent: number | null;
  memory_percent: number | null;
  memory_used_mb: number | null;
  memory_total_mb: number | null;
  disk_percent: number | null;
  disk_free_gb: number | null;
  components: Array<{
    name: string;
    status: string;
    detail: string;
    metrics: Record<string, unknown>;
  }>;
}

export const adminService = {
  getDashboard: () => apiRequest<AdminDashboard>("/admin/dashboard"),
  listUsers: (params?: { search?: string; role?: string; is_active?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set("search", params.search);
    if (params?.role) qs.set("role", params.role);
    if (params?.is_active === "true" || params?.is_active === "false")
      qs.set("is_active", params.is_active);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<AdminUserItem[]>(`/admin/users${suffix}`);
  },
  getUserDetail: (id: string) => apiRequest<AdminUserDetail>(`/admin/users/${id}`),
  updateUser: (id: string, body: { is_active?: boolean; role?: string; is_verified?: boolean }) =>
    apiRequest<AdminUserItem>(`/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  listTools: () => apiRequest<AdminToolItem[]>("/admin/tools"),
  updateTool: (
    id: string,
    body: Partial<Pick<AdminToolItem, "status" | "name" | "description" | "max_file_size_mb" | "is_guest_allowed" | "is_popular">>
  ) =>
    apiRequest<AdminToolItem>(`/admin/tools/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  listJobs: (params?: { status?: string; tool_slug?: string; user_id?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.tool_slug) qs.set("tool_slug", params.tool_slug);
    if (params?.user_id) qs.set("user_id", params.user_id);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<AdminJobItem[]>(`/admin/jobs${suffix}`);
  },
  cancelJob: (id: string) => apiRequest<AdminJobItem>(`/admin/jobs/${id}/cancel`, { method: "POST" }),
  retryJob: (id: string) => apiRequest<AdminJobItem>(`/admin/jobs/${id}/retry`, { method: "POST" }),
  getStorage: () => apiRequest<AdminStorage>("/admin/storage"),
  runCleanup: () => apiRequest<Record<string, number>>("/admin/storage/cleanup", { method: "POST" }),
  getSettings: () => apiRequest<AdminSettings>("/admin/settings"),
  updateSettings: (body: Partial<AdminSettings>) =>
    apiRequest<AdminSettings>("/admin/settings", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  listAuditLogs: (params?: { action?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.action) qs.set("action", params.action);
    if (params?.search) qs.set("search", params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<AdminAuditLog[]>(`/admin/audit-logs${suffix}`);
  },
  getSystemHealth: () => apiRequest<AdminSystemHealth>("/admin/system-health"),
};
