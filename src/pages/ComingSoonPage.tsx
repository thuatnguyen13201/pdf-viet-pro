import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Sparkles, ArrowRight } from 'lucide-react';
import { LIVE_TOOLS, PDF_TOOLS } from '../data/tools';
import { ToolIcon } from '../components/ToolIcon';
import { cn } from '../utils/cn';

interface ComingSoonPageProps {
  category: 'convert' | 'security';
}

export function ComingSoonPage({ category }: ComingSoonPageProps) {
  const isConvert = category === 'convert';
  const title = isConvert ? 'Chuyển đổi PDF' : 'Bảo mật & Chỉnh sửa PDF';
  const subtitle = isConvert
    ? 'Bộ công cụ chuyển đổi qua lại giữa PDF, Word và Hình ảnh độ nét cao đang được hoàn thiện để chạy hoàn toàn trên trình duyệt.'
    : 'Các tính năng đặt mật khẩu mã hóa, mở khóa và đóng dấu bản quyền Watermark sẽ sớm ra mắt trên PDF VIỆT PRO.';

  const upcomingItems = PDF_TOOLS.filter((t) => t.category === category);

  return (
    <div className="bg-dot-pattern min-h-[calc(100vh-4rem)] px-4 py-12 sm:px-6">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="mx-auto max-w-4xl"
      >
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Quay về Trang chủ</span>
        </Link>

        <div className="mt-6 rounded-3xl border border-slate-200/80 bg-white p-8 shadow-sm sm:p-10">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-[#E5322D]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Đang phát triển • Sắp ra mắt</span>
          </div>

          <h1 className="mt-3 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            {title}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
            {subtitle}
          </p>

          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {upcomingItems.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4"
              >
                <div
                  className={cn(
                    'flex h-10 w-10 items-center justify-center rounded-xl',
                    item.iconBg,
                    item.iconText
                  )}
                >
                  <ToolIcon name={item.iconName} className="h-5 w-5" />
                </div>
                <p className="mt-3 text-sm font-bold text-slate-900">
                  {item.name}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {item.description}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-8 border-t border-slate-100 pt-6">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">
              Trải nghiệm các công cụ đã sẵn sàng ngay bây giờ
            </p>
            <div className="flex flex-wrap gap-2.5">
              {LIVE_TOOLS.map((tool) => (
                <Link
                  key={tool.id}
                  to={tool.route}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-800 transition-all hover:border-[#E5322D] hover:bg-rose-50 hover:text-[#E5322D]"
                >
                  <span>{tool.name}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
