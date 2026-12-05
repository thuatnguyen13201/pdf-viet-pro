import React from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  PenTool,
  Layers,
  Gauge,
  ShieldCheck,
  ScanSearch,
  Bot,
  Briefcase,
} from "lucide-react";
import { Card } from "@/components/ui/Card";

const CATEGORIES = [
  {
    slug: "chuyen-doi",
    name: "Chuyển đổi",
    count: "15 công cụ",
    desc: "Word, Excel, PowerPoint, JPG, PNG, TXT, HTML, EPUB sang PDF và ngược lại.",
    icon: ArrowLeftRight,
    href: "/cong-cu?category=chuyen-doi",
  },
  {
    slug: "chinh-sua-pdf",
    name: "Chỉnh sửa",
    count: "9 công cụ",
    desc: "Thêm văn bản, hình ảnh, ghi chú, tô sáng, xoay, xóa, đánh số và cắt trang.",
    icon: PenTool,
    href: "/cong-cu?category=chinh-sua-pdf",
  },
  {
    slug: "ghep-va-tach",
    name: "Ghép và tách",
    count: "7 công cụ",
    desc: "Ghép nhiều PDF, tách từng trang, khoảng trang, trích xuất và xoay hàng loạt.",
    icon: Layers,
    href: "/cong-cu?category=ghep-va-tach",
  },
  {
    slug: "nen-pdf",
    name: "Nén",
    count: "5 công cụ",
    desc: "Nén nhẹ, trung bình, mạnh, giảm dung lượng ảnh và tối ưu cấu trúc PDF.",
    icon: Gauge,
    href: "/cong-cu?category=nen-pdf",
  },
  {
    slug: "bao-mat",
    name: "Bảo mật",
    count: "5 công cụ",
    desc: "Đặt/gỡ mật khẩu, che dữ liệu nhạy cảm thực sự, đóng dấu Watermark và làm phẳng.",
    icon: ShieldCheck,
    href: "/cong-cu?category=bao-mat",
  },
  {
    slug: "ocr",
    name: "OCR",
    count: "4 công cụ",
    desc: "Nhận dạng tiếng Việt có dấu trên PDF scan, ảnh, OCR sang Word và PDF tìm kiếm.",
    icon: ScanSearch,
    href: "/cong-cu?category=ocr",
  },
  {
    slug: "ai-pdf",
    name: "AI",
    count: "3 công cụ (Gemini API)",
    desc: "Tóm tắt tài liệu dài, hỏi đáp dẫn trang chính xác và dịch Anh – Việt / Việt – Anh.",
    icon: Bot,
    href: "/ai-pdf",
  },
  {
    slug: "van-phong",
    name: "Công cụ văn phòng",
    count: "Tích hợp LibreOffice",
    desc: "Xử lý DOCX, XLSX, PPTX đồng bộ cho doanh nghiệp, nhóm và xử lý hàng loạt.",
    icon: Briefcase,
    href: "/cong-cu?category=chuyen-doi",
  },
];

export function ToolCategoriesSection() {
  return (
    <section className="border-t border-slate-200/70 bg-white py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-slate-900">Danh mục 48 công cụ toàn diện</h2>
          <p className="mt-2 text-sm text-slate-600">
            Phân nhóm khoa học theo đúng quy trình xử lý tài liệu văn phòng tại Việt Nam.
          </p>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            return (
              <Link key={cat.slug} href={cat.href} className="group block">
                <Card className="h-full bg-[#F4F7FB]/60 hover:-translate-y-0.5 hover:border-[#1769D2]/50 hover:bg-white hover:shadow-md">
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#1769D2] shadow-sm">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="text-xs font-semibold text-[#1769D2]">{cat.count}</span>
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900">{cat.name}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{cat.desc}</p>
                </Card>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
