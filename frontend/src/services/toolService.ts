import { apiRequest } from "@/services/apiClient";
import type { ToolCatalog } from "@/types";

export const toolService = {
  async getCatalog(): Promise<ToolCatalog> {
    return apiRequest<ToolCatalog>("/tools", { method: "GET" });
  },
};
