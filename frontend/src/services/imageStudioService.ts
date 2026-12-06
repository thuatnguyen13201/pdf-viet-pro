import { apiRequest } from "@/services/apiClient";
import type { ImageHistoryRecord, SignatureItem } from "@/types";

export const imageStudioService = {
  async recordHistory(params: {
    toolSlug: "image-sharpen" | "image-remove-bg" | "signature-bold";
    actionSummary: string;
    metadata?: Record<string, unknown>;
    outputBlob?: Blob;
    outputFilename?: string;
  }): Promise<ImageHistoryRecord> {
    const formData = new FormData();
    formData.append("tool_slug", params.toolSlug);
    formData.append("action_summary", params.actionSummary);
    formData.append("metadata_json", JSON.stringify(params.metadata || {}));
    if (params.outputBlob && params.outputFilename) {
      formData.append("output_image", params.outputBlob, params.outputFilename);
    }
    return apiRequest<ImageHistoryRecord>("/image-studio/history", {
      method: "POST",
      body: formData,
    });
  },

  async listSignatures(): Promise<SignatureItem[]> {
    return apiRequest<SignatureItem[]>("/signatures", { method: "GET" });
  },

  async saveSignature(name: string, pngBlob: Blob): Promise<SignatureItem> {
    const formData = new FormData();
    formData.append("name", name);
    formData.append("file", pngBlob, "chu_ky.png");
    return apiRequest<SignatureItem>("/signatures", {
      method: "POST",
      body: formData,
    });
  },

  async deleteSignature(signatureId: string): Promise<{ deleted: boolean }> {
    return apiRequest<{ deleted: boolean }>(`/signatures/${signatureId}`, {
      method: "DELETE",
    });
  },
};
