import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Crown,
  Lock,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSystemConfig } from '../context/SystemConfigContext';
import { cn } from '../utils/cn';

export function LimitAlertModal() {
  const { config } = useSystemConfig();
  const { role, limitAlert, closeLimitAlert, openAuthModal } = useAuth();

  const isMaintenance = limitAlert?.reason === 'maintenance';
  const isMemberOnly = limitAlert?.reason === 'member-only';

  return (
    <AnimatePresence>
      {limitAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeLimitAlert}
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            role="alertdialog"
            aria-modal="true"
            aria-label={limitAlert.title}
            className="relative z-10 w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-7"
          >
            <button
              type="button"
              onClick={closeLimitAlert}
              aria-label="Đóng thông báo"
              className="absolute top-4 right-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>

            <div
              className={cn(
                'flex h-12 w-12 items-center justify-center rounded-2xl',
                isMaintenance
                  ? 'bg-amber-50 text-amber-600'
                  : isMemberOnly
                    ? 'bg-indigo-50 text-indigo-600'
                    : 'bg-rose-50 text-[#E5322D]'
              )}
            >
              {isMaintenance ? (
                <Wrench className="h-6 w-6" />
              ) : isMemberOnly ? (
                <Lock className="h-6 w-6" />
              ) : (
                <AlertTriangle className="h-6 w-6" />
              )}
            </div>

            <h3 className="mt-4 text-lg font-extrabold text-slate-900">
              {limitAlert.title}
            </h3>

            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {limitAlert.message}
            </p>

            {/* Quick comparison strip when guest hits a limit */}
            {role === 'guest' && !isMaintenance && (
              <div className="mt-4 rounded-2xl border border-rose-200/80 bg-rose-50/50 p-3.5 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-[#E5322D]">
                  <Crown className="h-4 w-4" />
                  <span>Hạn mức dành cho Thành viên (Miễn phí)</span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-slate-700">
                  <div>
                    • Dung lượng:{' '}
                    <strong>{config.memberLimits.maxFileSizeMB} MB</strong>
                  </div>
                  <div>
                    • Số trang:{' '}
                    <strong>{config.memberLimits.maxPagesPerPdf} trang</strong>
                  </div>
                  <div>
                    • Lượt/ngày:{' '}
                    <strong>
                      {config.memberLimits.maxDailyUses === null
                        ? 'Không giới hạn'
                        : `${config.memberLimits.maxDailyUses} lượt`}
                    </strong>
                  </div>
                  <div>
                    • Gộp cùng lúc:{' '}
                    <strong>{config.memberLimits.maxFilesPerBatch} tệp</strong>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={closeLimitAlert}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
              >
                Đã hiểu
              </button>

              {limitAlert.showAuthCta && role === 'guest' && (
                <button
                  type="button"
                  onClick={() =>
                    openAuthModal('register', limitAlert.message)
                  }
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#E5322D] px-4 py-2.5 text-xs font-bold text-white shadow-sm shadow-rose-500/25 transition-colors hover:bg-[#d32823]"
                >
                  <span>Đăng nhập / Đăng ký ngay</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
