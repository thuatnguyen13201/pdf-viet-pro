import React from "react";
import Link from "next/link";
import { FileText } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-8 md:grid-cols-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1769D2] text-white">
                <FileText className="h-4 w-4" />
              </div>
              <span className="text-base font-bold text-slate-900">PDF VIỆT PRO</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-500">
              Nền tảng xử lý PDF, OCR tiếng Việt và Trợ lý AI đọc hiểu tài liệu
              trực tuyến an toàn, minh bạch.
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-900">Sản phẩm</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li><Link href="/cong-cu" className="hover:text-[#1769D2]">Tất cả 48 công cụ</Link></li>
              <li><Link href="/ai-pdf" className="hover:text-[#1769D2]">AI đọc & tóm tắt PDF</Link></li>
              <li><Link href="/cong-cu?category=ocr" className="hover:text-[#1769D2]">OCR tiếng Việt</Link></li>
              <li><Link href="/#gia-dich-vu" className="hover:text-[#1769D2]">Giá dịch vụ</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-900">Thông tin</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li><Link href="/#gioi-thieu" className="hover:text-[#1769D2]">Giới thiệu</Link></li>
              <li><Link href="/#huong-dan" className="hover:text-[#1769D2]">Hướng dẫn</Link></li>
              <li><Link href="/#lien-he" className="hover:text-[#1769D2]">Liên hệ</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-900">Pháp lý & Bảo mật</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li><Link href="/#chinh-sach-bao-mat" className="hover:text-[#1769D2]">Chính sách bảo mật</Link></li>
              <li><Link href="/#dieu-khoan" className="hover:text-[#1769D2]">Điều khoản sử dụng</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-slate-100 pt-6 text-xs text-slate-500 sm:flex-row">
          <p>© {new Date().getFullYear()} PDF VIỆT PRO. Bảo lưu mọi quyền.</p>
          <p>Dữ liệu tạm tự động hết hạn theo chính sách bảo mật.</p>
        </div>
      </div>
    </footer>
  );
}
