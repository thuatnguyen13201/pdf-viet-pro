import { apiRequest, getApiBaseUrl } from "@/services/apiClient";
import type {
  HistoryItem,
  PdfCompareResult,
  PdfPreviewInfo,
  PdfProcessResult,
  PdfSplitResult,
} from "@/types";

export const pdfService = {
  async previewPdfInfo(file: File): Promise<PdfPreviewInfo> {
    const formData = new FormData();
    formData.append("file", file);
    return apiRequest<PdfPreviewInfo>(
      "/pdf/preview-info",
      {
        method: "POST",
        body: formData,
      },
      120000
    );
  },

  async splitPdfAdvanced(params: {
    mode: "ranges" | "each_page" | "custom" | "fixed_group";
    ranges?: Array<{ from_page: number; to_page: number }>;
    excludePages?: string;
    customRange?: string;
    pagesPerFile?: number;
    outputPrefix?: string;
    compress?: boolean;
    fileId?: string;
    previewToken?: string;
    file?: File;
  }): Promise<PdfSplitResult> {
    const formData = new FormData();
    formData.append("mode", params.mode);
    formData.append("ranges_json", JSON.stringify(params.ranges || []));
    formData.append("exclude_pages", params.excludePages || "");
    formData.append("custom_range", params.customRange || "");
    formData.append("pages_per_file", String(params.pagesPerFile ?? 5));
    formData.append("output_prefix", params.outputPrefix || "");
    formData.append("compress", String(params.compress ?? true));
    if (params.fileId) {
      formData.append("file_id", params.fileId);
    }
    if (params.previewToken) {
      formData.append("preview_token", params.previewToken);
    }
    if (params.file) {
      formData.append("file", params.file);
    }
    return apiRequest<PdfSplitResult>(
      "/pdf/split",
      {
        method: "POST",
        body: formData,
      },
      180000
    );
  },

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

  async comparePdfs(fileA: File, fileB: File): Promise<PdfCompareResult> {
    const formData = new FormData();
    formData.append("file_a", fileA);
    formData.append("file_b", fileB);
    return apiRequest<PdfCompareResult>(
      "/pdf/compare",
      {
        method: "POST",
        body: formData,
      },
      120000
    );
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
