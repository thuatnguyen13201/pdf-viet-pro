import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Crown, Lock, Settings, Wrench } from 'lucide-react';
import { PDF_TOOLS } from '../data/tools';
import { useAuth } from '../context/AuthContext';
import { useSystemConfig } from '../context/SystemConfigContext';

interface ToolGuardProps {
  toolId: string;
  children: ReactNode;
}

export function ToolGuard({ toolId, children }: ToolGuardProps) {
  const { config, getToolConfig } = useSystemConfig();
  const { role, openAuthModal } = useAuth();

  const tool = PDF_TOOLS.find((t) => t.id === toolId);
  const toolCfg = getToolConfig(toolId);

  if (!toolCfg.enabled) {
    return (
      <div className="bg-dot-pattern flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-lg"
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <Wrench className="h-8 w-8" />
          </div>
          <span className="mt-4 inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
            Đang bảo trì
          </span>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900">
            {tool?.name ?? 'Công cụ'} tạm thời bảo trì
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Quản trị viên đã tạm tắt công cụ này để kiểm tra hoặc nâng cấp chất
            lượng xử lý. Bạn vui lòng quay lại sau hoặc dùng các công cụ khác.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Quay về Trang chủ</span>
            </Link>

            {role === 'admin' && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-5 py-2.5 text-sm font-bold text-[#E5322D] transition-colors hover:bg-rose-100"
              >
                <Settings className="h-4 w-4" />
                <span>Mở lại trong Trang Quản trị</span>
              </Link>
            )}
          </div>
        </motion.div>
      </div>
    );
  }

  if (toolCfg.badge === 'member-only' && role === 'guest') {
    return (
      <div className="bg-dot-pattern flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-lg"
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Lock className="h-8 w-8" />
          </div>
          <span className="mt-4 inline-flex items-center gap-1 rounded-full bg-indigo-100 px-3 py-1 text-xs font-bold text-indigo-700">
            <Crown className="h-3.5 w-3.5" />
            <span>Chỉ dành cho Thành viên</span>
          </span>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900">
            Đăng nhập để sử dụng {tool?.name ?? 'công cụ này'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Công cụ này hiện đang giới hạn dành riêng cho Thành viên của{' '}
            <strong>{config.siteSettings.siteName}</strong>. Đăng ký miễn phí chỉ
            mất vài giây để mở khóa ngay hạn mức{' '}
            <strong>{config.memberLimits.maxFileSizeMB} MB</strong>!
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() =>
                openAuthModal(
                  'login',
                  `Công cụ "${tool?.name}" yêu cầu tài khoản Thành viên để sử dụng.`
                )
              }
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#E5322D] px-5 py-2.5 text-sm font-bold text-white shadow-sm shadow-rose-500/25 transition-colors hover:bg-[#d32823]"
            >
              <Crown className="h-4 w-4" />
              <span>Đăng nhập / Đăng ký miễn phí</span>
            </button>

            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Về Trang chủ</span>
            </Link>
          </div>
        </motion.div>
      </div>
    );
  }

  return <>{children}</>;
}
