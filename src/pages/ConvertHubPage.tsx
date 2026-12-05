import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react';
import { PDF_TOOLS, type ToolDefinition } from '../data/tools';
import { useSystemConfig } from '../context/SystemConfigContext';
import { ToolIcon } from '../components/ToolIcon';
import { cn } from '../utils/cn';

function ConvertToolCard({ tool }: { tool: ToolDefinition }) {
  const { getToolConfig, getToolDisplayBadge } = useSystemConfig();
  const cfg = getToolConfig(tool.id);
  const badge = getToolDisplayBadge(tool);

  return (
    <Link
      to={tool.route}
      className={cn(
        'group flex items-start gap-4 rounded-2xl border border-slate-200/85 bg-white p-4 shadow-2xs transition-all hover:-translate-y-0.5 hover:shadow-md',
        tool.hoverBorder,
        !cfg.enabled && 'bg-slate-50/90 opacity-75'
      )}
    >
      <div
        className={cn(
          'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-105',
          tool.iconBg,
          tool.iconText
        )}
      >
        <ToolIcon name={tool.iconName} className="h-5 w-5" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="truncate text-sm font-extrabold text-slate-900 group-hover:text-[#E5322D]">
              {tool.name}
            </h3>
            {!cfg.enabled ? (
              <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                Đang bảo trì
              </span>
            ) : (
              badge?.type === 'member-only' && (
                <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                  Thành viên
                </span>
              )
            )}
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#E5322D]" />
        </div>
        <p className="mt-1 text-xs leading-relaxed text-slate-600">
          {tool.description}
        </p>
      </div>
    </Link>
  );
}

export function ConvertHubPage() {
  const toPdfTools = PDF_TOOLS.filter((t) => t.convertGroup === 'to-pdf');
  const fromPdfTools = PDF_TOOLS.filter((t) => t.convertGroup === 'from-pdf');

  return (
    <div className="bg-dot-pattern min-h-[calc(100vh-4rem)] px-4 py-10 sm:px-6 lg:py-12">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="mx-auto max-w-6xl"
      >
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Quay về Trang chủ</span>
        </Link>

        <div className="mt-6">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-[#E5322D]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>10 công cụ Chuyển đổi PDF • 100% xử lý trên trình duyệt</span>
          </div>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Trung tâm Chuyển đổi PDF
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
            Chuyển đổi hai chiều giữa PDF và Hình ảnh, Word, PowerPoint, Excel,
            HTML cùng chuẩn lưu trữ dài hạn PDF/A.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left Column: CHUYỂN SANG PDF */}
          <div className="rounded-3xl border border-slate-200/85 bg-white/85 p-5 shadow-xs sm:p-6">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                CHUYỂN SANG PDF (5 công cụ)
              </h2>
              <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-[#E5322D]">
                Đầu ra .PDF
              </span>
            </div>
            <div className="space-y-3">
              {toPdfTools.map((tool) => (
                <ConvertToolCard key={tool.id} tool={tool} />
              ))}
            </div>
          </div>

          {/* Right Column: CHUYỂN ĐỔI TỪ PDF */}
          <div className="rounded-3xl border border-slate-200/85 bg-white/85 p-5 shadow-xs sm:p-6">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                CHUYỂN ĐỔI TỪ PDF (5 công cụ)
              </h2>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                Từ .PDF gốc
              </span>
            </div>
            <div className="space-y-3">
              {fromPdfTools.map((tool) => (
                <ConvertToolCard key={tool.id} tool={tool} />
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
