import React, { Suspense } from "react";
import { GeminiPdfWorkbench } from "@/components/ai/GeminiPdfWorkbench";

export default function AiPdfPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-8">
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
          AI Đọc, Tóm tắt, Hỏi đáp & Dịch PDF
        </h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          Vận hành bởi Google Gemini API (<code className="rounded bg-slate-200/70 px-1.5 py-0.5 text-xs">gemini-4-hydrogen</code> &{" "}
          <code className="rounded bg-slate-200/70 px-1.5 py-0.5 text-xs">gemini-decision-1</code>) trực tiếp từ máy chủ bảo mật.
          Mọi câu trả lời đều kèm số trang tham chiếu và chỉ gửi dữ liệu khi bạn đồng ý.
        </p>
      </div>
      <Suspense fallback={<div className="text-sm text-slate-500">Đang tải công cụ AI PDF...</div>}>
        <GeminiPdfWorkbench />
      </Suspense>
    </div>
  );
}
