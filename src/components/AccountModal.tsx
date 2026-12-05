import { AnimatePresence, motion } from 'framer-motion';
import {
  Clock,
  Crown,
  FileText,
  History,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSystemConfig } from '../context/SystemConfigContext';
import { formatBytes } from '../utils/pageParser';
import { cn } from '../utils/cn';

function formatVnDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function AccountModal() {
  const { activityLogs } = useSystemConfig();
  const {
    currentUser,
    role,
    dailyUsed,
    dailyLimit,
    remainingDailyUses,
    activeLimits,
    accountModalOpen,
    accountModalTab,
    setAccountModalTab,
    closeAccountModal,
  } = useAuth();

  if (!currentUser) return null;

  const myLogs = activityLogs.filter(
    (log) =>
      log.userId === currentUser.id ||
      (log.userEmail &&
        log.userEmail.toLowerCase() === currentUser.email.toLowerCase())
  );

  const initials = currentUser.name
    .split(' ')
    .filter(Boolean)
    .slice(-2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <AnimatePresence>
      {accountModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeAccountModal}
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            role="dialog"
            aria-modal="true"
            aria-label="Hồ sơ cá nhân và Lịch sử tệp"
            className="relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-6 py-4">
              <div className="flex items-center gap-3">
                {currentUser.avatarUrl ? (
                  <img
                    src={currentUser.avatarUrl}
                    alt={currentUser.name}
                    referrerPolicy="no-referrer"
                    className="h-11 w-11 shrink-0 rounded-2xl object-cover ring-1 ring-slate-200 shadow-xs"
                  />
                ) : (
                  <div
                    className={cn(
                      'flex h-11 w-11 items-center justify-center rounded-2xl text-sm font-extrabold text-white shadow-xs',
                      role === 'admin'
                        ? 'bg-gradient-to-br from-[#E5322D] to-[#F43F5E]'
                        : 'bg-gradient-to-br from-indigo-600 to-blue-600'
                    )}
                  >
                    {initials || 'TV'}
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-extrabold text-slate-900">
                      {currentUser.name}
                    </h2>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold',
                        role === 'admin'
                          ? 'bg-rose-100 text-[#E5322D]'
                          : 'bg-indigo-100 text-indigo-700'
                      )}
                    >
                      {role === 'admin' ? (
                        <>
                          <ShieldCheck className="h-3 w-3" />
                          <span>Quản trị viên</span>
                        </>
                      ) : (
                        <>
                          <Crown className="h-3 w-3" />
                          <span>Thành viên</span>
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">{currentUser.email}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeAccountModal}
                aria-label="Đóng cửa sổ"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex gap-2 border-b border-slate-100 px-6 pt-3 pb-2">
              <button
                type="button"
                onClick={() => setAccountModalTab('profile')}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors',
                  accountModalTab === 'profile'
                    ? 'bg-rose-50 text-[#E5322D]'
                    : 'text-slate-600 hover:bg-slate-50'
                )}
              >
                <User className="h-3.5 w-3.5" />
                <span>Hồ sơ cá nhân</span>
              </button>

              <button
                type="button"
                onClick={() => setAccountModalTab('history')}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors',
                  accountModalTab === 'history'
                    ? 'bg-rose-50 text-[#E5322D]'
                    : 'text-slate-600 hover:bg-slate-50'
                )}
              >
                <History className="h-3.5 w-3.5" />
                <span>Lịch sử tệp ({myLogs.length})</span>
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6">
              {accountModalTab === 'profile' ? (
                <div className="space-y-5">
                  {/* Usage Today */}
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                      <span>Hạn mức xử lý hôm nay</span>
                      <span className="text-[#E5322D]">
                        {dailyLimit === null
                          ? `Đã dùng ${dailyUsed} lượt • Không giới hạn`
                          : `Còn ${remainingDailyUses}/${dailyLimit} lượt`}
                      </span>
                    </div>
                    {dailyLimit !== null && (
                      <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#E5322D] to-[#F43F5E] transition-all"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round((dailyUsed / Math.max(1, dailyLimit)) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                    )}
                    <p className="mt-2 text-[11px] text-slate-500">
                      Tổng cộng bạn đã xử lý{' '}
                      <strong>{currentUser.totalUses}</strong> lượt tài liệu từ
                      ngày {new Date(currentUser.createdAt).toLocaleDateString('vi-VN')}.
                    </p>
                  </div>

                  {/* Role Limits */}
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                      Hạn mức tài khoản hiện tại
                    </h3>
                    <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5">
                        <p className="text-[11px] text-slate-500">
                          Dung lượng / tệp
                        </p>
                        <p className="mt-1 text-base font-extrabold text-slate-900">
                          {role === 'admin'
                            ? 'Không giới hạn'
                            : `${activeLimits.maxFileSizeMB} MB`}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5">
                        <p className="text-[11px] text-slate-500">
                          Lượt / ngày
                        </p>
                        <p className="mt-1 text-base font-extrabold text-slate-900">
                          {dailyLimit === null
                            ? 'Không giới hạn'
                            : `${dailyLimit} lượt`}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5">
                        <p className="text-[11px] text-slate-500">
                          Số trang / tệp
                        </p>
                        <p className="mt-1 text-base font-extrabold text-slate-900">
                          {role === 'admin'
                            ? 'Không giới hạn'
                            : `${activeLimits.maxPagesPerPdf} trang`}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5">
                        <p className="text-[11px] text-slate-500">
                          Gộp cùng lúc
                        </p>
                        <p className="mt-1 text-base font-extrabold text-slate-900">
                          {role === 'admin'
                            ? 'Không giới hạn'
                            : `${activeLimits.maxFilesPerBatch} tệp`}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : myLogs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center">
                  <FileText className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-bold text-slate-700">
                    Chưa có lịch sử xử lý tệp nào
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Mỗi khi bạn xử lý hoặc chuyển đổi tài liệu, lịch sử sẽ được
                    lưu tại đây.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {myLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900">
                          {log.fileName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Công cụ:{' '}
                          <strong className="text-slate-700">
                            {log.toolName}
                          </strong>{' '}
                          • {formatBytes(log.fileSize)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-slate-400">
                        <Clock className="h-3.5 w-3.5" />
                        <span>{formatVnDateTime(log.timestamp)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
