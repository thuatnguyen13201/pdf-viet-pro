import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import { PDF_TOOLS } from '../data/tools';
import { useSystemConfig } from '../context/SystemConfigContext';
import { ToolIcon } from '../components/ToolIcon';
import { cn } from '../utils/cn';

export function SecurityHubPage() {
  const { getToolConfig, getToolDisplayBadge } = useSystemConfig();
  const securityTools = PDF_TOOLS.filter((t) => t.category === 'security');

  return (
    <div className="bg-dot-pattern min-h-[calc(100vh-4rem)] px-4 py-10 sm:px-6 lg:py-12">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="mx-auto max-w-5xl"
      >
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Quay về Trang chủ</span>
        </Link>

        <div className="mt-6">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Chỉnh sửa &amp; Bảo mật PDF • 100% xử lý trên trình duyệt</span>
          </div>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Công cụ Chỉnh sửa &amp; Bảo mật PDF
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
            Đánh số trang, chèn Watermark bản quyền, ký tên điện tử và khóa tệp
            PDF bằng mật khẩu an toàn tuyệt đối ngay trên trình duyệt.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2">
          {securityTools.map((tool) => {
            const cfg = getToolConfig(tool.id);
            const dynBadge = getToolDisplayBadge(tool);
            return (
              <Link
                key={tool.id}
                to={tool.route}
                className={cn(
                  'group flex flex-col justify-between rounded-3xl border border-slate-200/85 bg-white p-6 shadow-xs transition-all hover:-translate-y-1 hover:shadow-lg',
                  tool.hoverBorder,
                  !cfg.enabled && 'bg-slate-50/90 opacity-75'
                )}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={cn(
                        'flex h-12 w-12 items-center justify-center rounded-2xl transition-transform group-hover:scale-105',
                        tool.iconBg,
                        tool.iconText
                      )}
                    >
                      <ToolIcon name={tool.iconName} className="h-6 w-6" />
                    </div>
                    {!cfg.enabled ? (
                      <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200/70">
                        Đang bảo trì
                      </span>
                    ) : (
                      dynBadge && (
                        <span
                          className={cn(
                            'rounded-full px-2.5 py-1 text-[11px] font-bold ring-1',
                            dynBadge.type === 'popular' &&
                              'bg-rose-50 text-[#E5322D] ring-rose-200/70',
                            dynBadge.type === 'new' &&
                              'bg-emerald-50 text-emerald-700 ring-emerald-200/70',
                            dynBadge.type === 'member-only' &&
                              'bg-indigo-50 text-indigo-700 ring-indigo-200/70'
                          )}
                        >
                          {dynBadge.label}
                        </span>
                      )
                    )}
                  </div>

                  <h2 className="mt-4 text-lg font-extrabold text-slate-900 group-hover:text-[#E5322D]">
                    {tool.name}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {tool.description}
                  </p>

                  {tool.highlights && (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {tool.highlights.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-lg border border-slate-200/70 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs font-bold text-[#E5322D]">
                  <span>
                    {cfg.enabled ? 'Mở công cụ ngay' : 'Đang bảo trì'}
                  </span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}
