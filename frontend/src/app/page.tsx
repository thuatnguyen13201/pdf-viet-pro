import React from "react";
import Link from "next/link";
import { CheckCircle2, Lock, Sparkles, Zap } from "lucide-react";
import { HeroUploadSection } from "@/components/home/HeroUploadSection";
import { PopularToolsSection } from "@/components/home/PopularToolsSection";
import { ToolCategoriesSection } from "@/components/home/ToolCategoriesSection";
import { Card } from "@/components/ui/Card";

export default function HomePage() {
  return (
    <div>
      <HeroUploadSection />
      <PopularToolsSection />
      <ToolCategoriesSection />

      {/* Giá trị nổi bật & Giới thiệu */}
      <section id="gioi-thieu" className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="grid gap-6 md:grid-cols-3">
          <Card>
            <Zap className="h-6 w-6 text-[#1769D2]" />
            <h3 className="mt-3 text-base font-bold text-slate-900">Xử lý thật, không giả lập</h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Mọi tài liệu được kiểm tra định dạng thực tế, xử lý trên worker tách biệt và
              không làm mất tệp gốc.
            </p>
          </Card>
          <Card>
            <Lock className="h-6 w-6 text-[#16A36A]" />
            <h3 className="mt-3 text-base font-bold text-slate-900">An toàn & Quyền riêng tư</h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Dữ liệu PDF chỉ được gửi tới Gemini AI khi có xác nhận đồng ý rõ ràng từ người dùng
              và tự động xóa theo TTL.
            </p>
          </Card>
          <Card>
            <Sparkles className="h-6 w-6 text-[#1769D2]" />
            <h3 className="mt-3 text-base font-bold text-slate-900">Trợ lý AI PDF dẫn trang</h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Tóm tắt, hỏi đáp và dịch tài liệu với trích dẫn số trang chính xác, chống bịa đặt thông tin.
            </p>
          </Card>
        </div>
      </section>

      {/* Giá dịch vụ */}
      <section id="gia-dich-vu" className="border-t border-slate-200/70 bg-white py-14">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="text-center">
            <h2 className="text-2xl font-bold text-slate-900">Gói sử dụng linh hoạt</h2>
            <p className="mt-2 text-sm text-slate-600">
              Dùng ngay ở chế độ Khách không cần đăng nhập hoặc nâng cấp Thành viên để lưu lịch sử.
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <Card className="border-slate-200">
              <h3 className="text-lg font-bold text-slate-900">Khách vãng lai</h3>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">Miễn phí</p>
              <ul className="mt-4 space-y-2 text-sm text-slate-600">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
                  Phiên khách riêng biệt, không cần đăng ký
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
                  Tối đa 5 lượt xử lý mỗi ngày, tệp tối đa 50 MB
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
                  Tự động xóa tệp tạm sau 24 giờ
                </li>
              </ul>
              <Link
                href="/ai-pdf"
                className="mt-6 block w-full rounded-xl border border-[#1769D2] py-2.5 text-center text-sm font-semibold text-[#1769D2] hover:bg-blue-50"
              >
                Dùng thử ngay
              </Link>
            </Card>

            <Card className="border-[#1769D2] bg-blue-50/30">
              <h3 className="text-lg font-bold text-[#1769D2]">Thành viên PDF VIỆT</h3>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">Đăng ký miễn phí</p>
              <ul className="mt-4 space-y-2 text-sm text-slate-600">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
                  Lưu lịch sử xử lý và hội thoại AI PDF
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
                  Hạn mức 50 lượt xử lý mỗi ngày
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
                  Bảo mật tài khoản bằng Argon2id & Cookie an toàn
                </li>
              </ul>
              <Link
                href="/register"
                className="mt-6 block w-full rounded-xl bg-[#1769D2] py-2.5 text-center text-sm font-semibold text-white hover:bg-[#1255AC]"
              >
                Tạo tài khoản ngay
              </Link>
            </Card>
          </div>
        </div>
      </section>
    </div>
  );
}
