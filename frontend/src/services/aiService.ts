import { apiRequest } from "@/services/apiClient";
import type { AiTaskType, PdfAnalyzeResult, PdfTriageResult } from "@/types";

export const aiService = {
  async analyzePdf(params: {
    file: File;
    taskType: AiTaskType;
    promptText?: string;
    userConsent: boolean;
  }): Promise<PdfAnalyzeResult> {
    const formData = new FormData();
    formData.append("file", params.file);
    formData.append("task_type", params.taskType);
    formData.append("user_consent", String(params.userConsent));
    if (params.promptText) {
      formData.append("prompt_text", params.promptText);
    }
    return apiRequest<PdfAnalyzeResult>("/ai/analyze-pdf", {
      method: "POST",
      body: formData,
    });
  },

  async triagePdf(params: {
    file: File;
    userConsent: boolean;
  }): Promise<PdfTriageResult> {
    const formData = new FormData();
    formData.append("file", params.file);
    formData.append("user_consent", String(params.userConsent));
    return apiRequest<PdfTriageResult>("/ai/triage-pdf", {
      method: "POST",
      body: formData,
    });
  },

  async askFollowUp(params: {
    conversationId: string;
    question: string;
    userConsent: boolean;
  }): Promise<PdfAnalyzeResult> {
    return apiRequest<PdfAnalyzeResult>(
      `/ai/conversations/${params.conversationId}/ask`,
      {
        method: "POST",
        body: JSON.stringify({
          question: params.question,
          user_consent: params.userConsent,
        }),
      }
    );
  },
};
