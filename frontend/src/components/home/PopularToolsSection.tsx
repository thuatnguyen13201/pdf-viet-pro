import React from "react";
import Link from "next/link";
import {
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  Minimize2,
  Combine,
  Scissors,
  ScanText,
  PenLine,
  Sparkles,
  FileType2,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

const POPULAR_TOOLS = [
  {
    name: "Ghép PDF",
    desc: "Gộp nhiều file PDF thành một tài liệu duy nhất.",
    href: "/xu-ly-pdf?tool=merge-pdf",
    icon: Combine,
    active: true,
  },
  {
    name: "Tách PDF",
    desc: "Tách từng trang hoặc theo khoảng trang PDF.",
    href: "/xu-ly-pdf?tool=split-each-page",
    icon: Scissors,
    active: true,
  },
  {
    name: "Nén PDF",
    desc: "Giảm dung lượng PDF tối ưu để gửi email.",
    href: "/xu-ly-pdf?tool=compress-medium",
    icon: Minimize2,
    active: true,
  },
  {
    name: "Chỉnh sửa PDF",
    desc: "Thêm văn bản, ảnh, ghi chú trực tiếp lên PDF.",
    href: "/xu-ly-pdf?tool=add-text-pdf",
    icon: PenLine,
    active: true,
  },
  {
    name: "PDF sang JPG",
    desc: "Xuất các trang PDF sang hình ảnh JPG sắc nét.",
    href: "/xu-ly-pdf?tool=pdf-to-jpg",
    icon: ImageIcon,
    active: true,
  },
  {
    name: "AI đọc PDF",
    desc: "Tóm tắt, hỏi đáp dẫn trang & dịch PDF bằng Gemini.",
    href: "/ai-pdf",
    icon: Sparkles,
    active: true,
  },
  {
    name: "PDF sang Word",
    desc: "Chuyển PDF thành DOCX (sẽ kích hoạt ở Giai đoạn 4).",
    href: null,
    icon: FileText,
    active: false,
  },
  {
    name: "Word sang PDF",
    desc: "Chuyển DOCX sang PDF bằng LibreOffice (Giai đoạn 4).",
    href: null,
    icon: FileType2,
    active: false,
  },
  {
    name: "PDF sang Excel",
    desc: "Nhận dạng bảng biểu sang XLSX (Giai đoạn 4).",
    href: null,
    icon: FileSpreadsheet,
    active: false,
  },
  {
    name: "OCR PDF",
    desc: "Nhận dạng chữ tiếng Việt có dấu từ file scan (vie+eng).",
    href: "/xu-ly-pdf?tool=ocr-scanned-pdf",
    icon: ScanText,
    active: true,
  },
];

export function PopularToolsSection() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Các công cụ phổ biến</h2>
          <p className="mt-1 text-sm text-slate-600">
            Mọi công cụ gắn nhãn Khả dụng đều xử lý trực tiếp trên Backend và cho phép tải kết quả ngay.
          </p>
        </div>
        <Link
          href="/cong-cu"
          className="text-sm font-semibold text-[#1769D2] hover:underline"
        >
          Xem tất cả 48 công cụ →
        </Link>
      </div>

      <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {POPULAR_TOOLS.map((tool) => {
          const Icon = tool.icon;
          const content = (
            <Card
              className={`h-full ${
                tool.active
                  ? "hover:-translate-y-0.5 hover:border-[#1769D2]/50 hover:shadow-md"
                  : "bg-slate-50/80 opacity-85"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                    tool.active
                      ? "bg-blue-50 text-[#1769D2] group-hover:bg-[#1769D2] group-hover:text-white"
                      : "bg-slate-200/70 text-slate-500"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <Badge tone={tool.active ? "success" : "neutral"}>
                  {tool.active ? "Khả dụng" : "Lộ trình"}
                </Badge>
              </div>
              <h3
                className={`mt-4 text-sm font-bold text-slate-900 ${
                  tool.active ? "group-hover:text-[#1769D2]" : ""
                }`}
              >
                {tool.name}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{tool.desc}</p>
            </Card>
          );

          return tool.href ? (
            <Link key={tool.name} href={tool.href} className="group block">
              {content}
            </Link>
          ) : (
            <div key={tool.name} aria-disabled="true">
              {content}
            </div>
          );
        })}
      </div>
    </section>
  );
}
