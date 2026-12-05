import { apiRequest, getApiBaseUrl } from "@/services/apiClient";
import type { HistoryItem, PdfProcessResult } from "@/types";

export const pdfService = {
  async processTool(params: {
    toolSlug: string;
    files: File[];
    options: Record<string, unknown>;
  }): Promise<PdfProcessResult> {
    const formData = new FormData();
    formData.append("tool_slug", params.toolSlug);
    formData.append("options_json", JSON.stringify(params.options));
    for (const f of params.files) {
      formData.append("files", f);
    }
    return apiRequest<PdfProcessResult>(
      "/pdf/process",
      {
        method: "POST",
        body: formData,
      },
      120000
    );
  },

  async getHistory(): Promise<HistoryItem[]> {
    return apiRequest<HistoryItem[]>("/history", { method: "GET" });
  },

  resolveDownloadUrl(apiRelativePath: string): string {
    const base = getApiBaseUrl();
    if (apiRelativePath.startsWith("http")) {
      return apiRelativePath;
    }
    if (apiRelativePath.startsWith("/api/v1")) {
      const originBase = base.replace(/\/api\/v1$/, "");
      return `${originBase}${apiRelativePath}`;
    }
    return `${base}${apiRelativePath}`;
  },
};
