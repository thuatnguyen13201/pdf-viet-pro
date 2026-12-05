import React, { Suspense } from "react";
import { PdfToolWorkspace } from "@/components/pdf/PdfToolWorkspace";

export default function ProcessPdfPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-8">
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
          Công cụ xử lý PDF trực tuyến
        </h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          Ghép, tách, xoay, nén, chèn văn bản/hình ảnh, che dữ liệu nhạy cảm và bảo mật PDF
          trực tiếp qua Backend PyMuPDF/pypdf và Object Storage MinIO.
        </p>
      </div>
      <Suspense fallback={<div className="text-sm text-slate-500">Đang tải không gian xử lý PDF...</div>}>
        <PdfToolWorkspace />
      </Suspense>
    </div>
  );
}
