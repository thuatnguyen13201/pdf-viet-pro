import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Crown,
  Database,
  FileText,
  HardDrive,
  Lock,
  Megaphone,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Unlock,
  Users,
  Wrench,
} from 'lucide-react';
import { PDF_TOOLS } from '../data/tools';
import { useAuth, getLocalTodayKey } from '../context/AuthContext';
import { useSystemConfig } from '../context/SystemConfigContext';
import { formatBytes } from '../utils/pageParser';
import { cn } from '../utils/cn';
import { ToolIcon } from '../components/ToolIcon';
import type {
  BannerTone,
  RoleLimits,
  SystemConfig,
  ToolBadgeType,
} from '../types/auth';

type AdminTabId = 'overview' | 'settings' | 'tools' | 'users';

const ADMIN_TABS: Array<{
  id: AdminTabId;
  label: string;
  subtitle: string;
  icon: typeof BarChart3;
}> = [
  {
    id: 'overview',
    label: 'Tổng quan & Thống kê',
    subtitle: 'KPI & biểu đồ sử dụng',
    icon: BarChart3,
  },
  {
    id: 'settings',
    label: 'Giới hạn & Hệ thống',
    subtitle: 'Khách, Thành viên, Banner',
    icon: Sliders,
  },
  {
    id: 'tools',
    label: 'Quản lý Công cụ',
    subtitle: `Bảo trì & gắn nhãn ${PDF_TOOLS.length} tool`,
    icon: Wrench,
  },
  {
    id: 'users',
    label: 'Người dùng & Nhật ký',
    subtitle: 'Tài khoản & lịch sử xử lý',
    icon: Users,
  },
];

const BADGE_OPTIONS: Array<{ value: ToolBadgeType; label: string }> = [
  { value: 'none', label: 'Không' },
  { value: 'popular', label: 'Phổ biến' },
  { value: 'new', label: 'Mới' },
  { value: 'ai-new', label: 'AI Mới' },
  { value: 'utility', label: 'Tiện ích' },
  { value: 'member-only', label: 'Chỉ dành cho Thành viên' },
];

function formatVnTime(iso: string): string {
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

interface RoleLimitsCardProps {
  title: string;
  subtitle: string;
  badgeText: string;
  badgeClass: string;
  limits: RoleLimits;
  maxMbCap: number;
  maxPagesCap: number;
  maxBatchCap: number;
  onChange: (next: RoleLimits) => void;
}

function RoleLimitsCard({
  title,
  subtitle,
  badgeText,
  badgeClass,
  limits,
  maxMbCap,
  maxPagesCap,
  maxBatchCap,
  onChange,
}: RoleLimitsCardProps) {
  const isUnlimitedDaily = limits.maxDailyUses === null;

  return (
    <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-extrabold text-slate-900">{title}</h3>
          <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
        </div>
        <span
          className={cn(
            'rounded-full px-3 py-1 text-[11px] font-bold',
            badgeClass
          )}
        >
          {badgeText}
        </span>
      </div>

      <div className="mt-5 space-y-5">
        {/* Max File Size (MB) */}
        <div>
          <div className="flex items-center justify-between gap-3">
            <label className="text-xs font-bold text-slate-700">
              Dung lượng tệp tải lên tối đa (MB)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={maxMbCap}
                value={limits.maxFileSizeMB}
                onChange={(e) =>
                  onChange({
                    ...limits,
                    maxFileSizeMB: Math.max(
                      1,
                      Math.min(maxMbCap, Number(e.target.value) || 1)
                    ),
                  })
                }
                className="h-9 w-20 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-right text-xs font-extrabold text-slate-900 outline-none focus:border-[#E5322D] focus:bg-white"
              />
              <span className="text-xs font-semibold text-slate-500">MB</span>
            </div>
          </div>
          <input
            type="range"
            min={1}
            max={maxMbCap}
            value={Math.min(maxMbCap, limits.maxFileSizeMB)}
            onChange={(e) =>
              onChange({
                ...limits,
                maxFileSizeMB: Number(e.target.value),
              })
            }
            className="mt-2 w-full accent-[#E5322D]"
          />
        </div>

        {/* Max Daily Uses */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="text-xs font-bold text-slate-700">
              Số lượt xử lý tối đa mỗi ngày
            </label>
            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-600">
                <input
                  type="checkbox"
                  checked={isUnlimitedDaily}
                  onChange={(e) =>
                    onChange({
                      ...limits,
                      maxDailyUses: e.target.checked
                        ? null
                        : badgeText === 'Khách'
                          ? 3
                          : 50,
                    })
                  }
                  className="h-4 w-4 rounded accent-[#E5322D]"
                />
                <span>Không giới hạn</span>
              </label>

              {!isUnlimitedDaily && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={limits.maxDailyUses ?? 1}
                    onChange={(e) =>
                      onChange({
                        ...limits,
                        maxDailyUses: Math.max(
                          1,
                          Math.min(1000, Number(e.target.value) || 1)
                        ),
                      })
                    }
                    className="h-9 w-20 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-right text-xs font-extrabold text-slate-900 outline-none focus:border-[#E5322D] focus:bg-white"
                  />
                  <span className="text-xs font-semibold text-slate-500">
                    lượt
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Max Pages Per PDF */}
        <div>
          <div className="flex items-center justify-between gap-3">
            <label className="text-xs font-bold text-slate-700">
              Số trang tối đa mỗi tệp PDF
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={maxPagesCap}
                value={limits.maxPagesPerPdf}
                onChange={(e) =>
                  onChange({
                    ...limits,
                    maxPagesPerPdf: Math.max(
                      1,
                      Math.min(maxPagesCap, Number(e.target.value) || 1)
                    ),
                  })
                }
                className="h-9 w-20 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-right text-xs font-extrabold text-slate-900 outline-none focus:border-[#E5322D] focus:bg-white"
              />
              <span className="text-xs font-semibold text-slate-500">
                trang
              </span>
            </div>
          </div>
          <input
            type="range"
            min={1}
            max={maxPagesCap}
            value={Math.min(maxPagesCap, limits.maxPagesPerPdf)}
            onChange={(e) =>
              onChange({
                ...limits,
                maxPagesPerPdf: Number(e.target.value),
              })
            }
            className="mt-2 w-full accent-[#E5322D]"
          />
        </div>

        {/* Max Files Per Batch */}
        <div>
          <div className="flex items-center justify-between gap-3">
            <label className="text-xs font-bold text-slate-700">
              Số tệp tối đa trong 1 lần Gộp / Ảnh sang PDF
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={maxBatchCap}
                value={limits.maxFilesPerBatch}
                onChange={(e) =>
                  onChange({
                    ...limits,
                    maxFilesPerBatch: Math.max(
                      1,
                      Math.min(maxBatchCap, Number(e.target.value) || 1)
                    ),
                  })
                }
                className="h-9 w-20 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-right text-xs font-extrabold text-slate-900 outline-none focus:border-[#E5322D] focus:bg-white"
              />
              <span className="text-xs font-semibold text-slate-500">tệp</span>
            </div>
          </div>
          <input
            type="range"
            min={1}
            max={maxBatchCap}
            value={Math.min(maxBatchCap, limits.maxFilesPerBatch)}
            onChange={(e) =>
              onChange({
                ...limits,
                maxFilesPerBatch: Number(e.target.value),
              })
            }
            className="mt-2 w-full accent-[#E5322D]"
          />
        </div>
      </div>
    </div>
  );
}

export function AdminDashboardPage() {
  const {
    config,
    activityLogs,
    isCloudConnected,
    updateConfig,
    resetConfigToDefaults,
    updateToolConfig,
    getToolConfig,
    clearActivityLogs,
  } = useSystemConfig();
  const {
    users,
    currentUser,
    role,
    isCloudAuth,
    profileSyncError,
    todayKey,
    updateUserRole,
    toggleUserLock,
    openAuthModal,
    refreshProfile,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminTabId>('overview');
  const [draftConfig, setDraftConfig] = useState<SystemConfig>(config);
  const [toolSearch, setToolSearch] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [userActionError, setUserActionError] = useState<string | null>(null);
  const [isRefreshingRole, setIsRefreshingRole] = useState(false);

  // Sync draft when external changes occur (like tool toggles or reset)
  useEffect(() => {
    setDraftConfig(config);
  }, [config]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  // Tab 1 KPI & Chart Computation (declared unconditionally before any early return)
  const localToday = getLocalTodayKey();
  const todayFilesCount = activityLogs.filter((log) => {
    try {
      const d = new Date(log.timestamp);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(d.getDate()).padStart(2, '0')}`;
      return key === localToday;
    } catch {
      return false;
    }
  }).length;

  const totalBytesProcessed = activityLogs.reduce(
    (acc, log) => acc + (log.fileSize || 0),
    0
  );

  const popularToolLabel = useMemo(() => {
    if (activityLogs.length === 0) return 'Chưa có dữ liệu';
    const counts = new Map<string, number>();
    for (const log of activityLogs) {
      counts.set(log.toolName, (counts.get(log.toolName) ?? 0) + 1);
    }
    let bestName = 'Cắt & Tách PDF';
    let bestCount = -1;
    counts.forEach((c, name) => {
      if (c > bestCount) {
        bestCount = c;
        bestName = name;
      }
    });
    return `${bestName} (${bestCount} lượt)`;
  }, [activityLogs]);

  const categoryChartData = useMemo(() => {
    const groups = [
      { key: 'split', label: 'Cắt PDF', color: 'bg-orange-500' },
      { key: 'merge', label: 'Gộp PDF', color: 'bg-[#E5322D]' },
      { key: 'compress', label: 'Nén PDF', color: 'bg-emerald-500' },
      { key: 'convert', label: 'Chuyển đổi', color: 'bg-blue-500' },
      { key: 'organize', label: 'Tổ chức trang', color: 'bg-indigo-500' },
      { key: 'security', label: 'Bảo mật & Ký', color: 'bg-violet-500' },
      { key: 'image-studio', label: 'Chỉnh sửa ảnh', color: 'bg-sky-500' },
    ] as const;

    const counts: Record<string, number> = {};
    for (const log of activityLogs) {
      counts[log.category] = (counts[log.category] ?? 0) + 1;
    }
    const maxVal = Math.max(1, ...Object.values(counts));
    return groups.map((g) => {
      const count = counts[g.key] ?? 0;
      return {
        ...g,
        count,
        percent: Math.round((count / maxVal) * 100),
      };
    });
  }, [activityLogs]);

  const filteredTools = useMemo(() => {
    const q = toolSearch.trim().toLowerCase();
    if (!q) return PDF_TOOLS;
    return PDF_TOOLS.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.categoryLabel.toLowerCase().includes(q) ||
        t.slug.includes(q)
    );
  }, [toolSearch]);

  // Protected Route Guard
  if (role !== 'admin') {
    return (
      <div className="bg-dot-pattern flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-lg"
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 text-[#E5322D]">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <span className="mt-4 inline-block rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-[#E5322D]">
            Khu vực giới hạn quyền truy cập
          </span>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900">
            Trang Quản trị viên (Admin)
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Chỉ tài khoản có vai trò <strong>Quản trị viên</strong> mới có
            quyền truy cập bảng điều khiển cấu hình hệ thống, quản lý công cụ và
            người dùng.
          </p>

          {currentUser && (
            <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left text-xs text-slate-700">
              <p>
                Bạn đang đăng nhập với tài khoản:{' '}
                <strong className="text-slate-900">{currentUser.email}</strong>{' '}
                (Vai trò hiện tại: <strong>Thành viên</strong>)
              </p>

              {profileSyncError && (
                <p className="mt-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 font-semibold text-rose-700">
                  {profileSyncError}
                </p>
              )}

              {isCloudAuth && (
                <div className="mt-2.5 space-y-2">
                  <p className="text-[11px] text-slate-500">
                    Nếu bạn vừa chạy lệnh SQL cấp quyền Admin cho email này,
                    hãy bấm nút tải lại quyền bên dưới hoặc kiểm tra xem câu
                    lệnh SQL đã chạy đúng email này chưa:
                  </p>
                  <pre className="overflow-x-auto rounded-xl bg-slate-900 p-2.5 text-[11px] text-emerald-300">
                    {`update public.profiles set role = 'admin' where lower(email) = lower('${currentUser.email}');`}
                  </pre>
                </div>
              )}
            </div>
          )}

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            {currentUser && isCloudAuth ? (
              <button
                type="button"
                disabled={isRefreshingRole}
                onClick={async () => {
                  setIsRefreshingRole(true);
                  try {
                    await refreshProfile();
                  } finally {
                    setIsRefreshingRole(false);
                  }
                }}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E5322D] px-5 py-2.5 text-sm font-bold text-white shadow-sm shadow-rose-500/25 hover:bg-[#d32823] disabled:opacity-60"
              >
                <RotateCcw
                  className={cn('h-4 w-4', isRefreshingRole && 'animate-spin')}
                />
                <span>
                  {isRefreshingRole
                    ? 'Đang kiểm tra quyền...'
                    : 'Tải lại quyền từ Supabase'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#E5322D] px-5 py-2.5 text-sm font-bold text-white shadow-sm shadow-rose-500/25 hover:bg-[#d32823]"
              >
                <Lock className="h-4 w-4" />
                <span>Đăng nhập tài khoản Admin</span>
              </button>
            )}
          </div>

          <div className="mt-5">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Quay về Trang chủ</span>
            </Link>
          </div>
        </motion.div>
      </div>
    );
  }

  const maintenanceCount = PDF_TOOLS.filter(
    (t) => !getToolConfig(t.id).enabled
  ).length;
  const memberOnlyCount = PDF_TOOLS.filter(
    (t) => getToolConfig(t.id).badge === 'member-only'
  ).length;

  const hasUnsavedSettings =
    JSON.stringify(draftConfig.guestLimits) !==
      JSON.stringify(config.guestLimits) ||
    JSON.stringify(draftConfig.memberLimits) !==
      JSON.stringify(config.memberLimits) ||
    JSON.stringify(draftConfig.siteSettings) !==
      JSON.stringify(config.siteSettings);

  const handleSaveSettings = () => {
    updateConfig({
      ...config,
      guestLimits: draftConfig.guestLimits,
      memberLimits: draftConfig.memberLimits,
      siteSettings: draftConfig.siteSettings,
    });
    showToast(
      'Đã lưu cấu hình và áp dụng ngay lập tức cho toàn bộ website!'
    );
  };

  const handleResetDefaults = () => {
    const reset = resetConfigToDefaults();
    setDraftConfig(reset);
    showToast('Đã khôi phục toàn bộ cài đặt về giá trị mặc định ban đầu.');
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F8FAFC] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="mx-auto max-w-[1400px]">
        {/* Top Admin Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#E5322D] to-[#F43F5E] text-white shadow-sm shadow-rose-500/25">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                  Bảng điều khiển Quản trị viên
                </h1>
                <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-[#E5322D]">
                  Real-time Config
                </span>
                <span
                  className={cn(
                    'rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                    isCloudConnected
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-800'
                  )}
                >
                  {isCloudConnected
                    ? 'Supabase Cloud: Đã kết nối'
                    : 'Chế độ Cục bộ (Chưa gắn Supabase)'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                Quản lý giới hạn Khách/Thành viên, trạng thái {PDF_TOOLS.length}{' '}
                công cụ, người
                dùng và nhật ký hệ thống.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Xem Trang chủ</span>
            </Link>
          </div>
        </div>

        {/* Toast Confirmation */}
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800 shadow-xs sm:text-sm"
          >
            <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-emerald-600" />
            <span>{toastMsg}</span>
          </motion.div>
        )}

        {/* Main 2-Column Dashboard Shell */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Navigation Sidebar */}
          <aside className="lg:col-span-3">
            <div className="sticky top-24 space-y-2 rounded-3xl border border-slate-200/80 bg-white p-3 shadow-xs">
              {ADMIN_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      'relative flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3.5 py-3 text-left transition-colors',
                      active
                        ? 'text-white'
                        : 'text-slate-700 hover:bg-slate-50'
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="admin-sidebar-pill"
                        transition={{
                          type: 'spring',
                          stiffness: 420,
                          damping: 34,
                        }}
                        className="absolute inset-0 rounded-2xl bg-[#E5322D] shadow-sm shadow-rose-500/25"
                      />
                    )}
                    <div
                      className={cn(
                        'relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 text-slate-600'
                      )}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <div className="relative z-10 min-w-0">
                      <p className="truncate text-xs font-extrabold sm:text-sm">
                        {tab.label}
                      </p>
                      <p
                        className={cn(
                          'truncate text-[11px]',
                          active ? 'text-rose-100' : 'text-slate-400'
                        )}
                      >
                        {tab.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}

              <div className="mt-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-3.5 text-[11px] text-slate-500">
                <p className="font-bold text-slate-700">
                  Đang đăng nhập: {currentUser?.name}
                </p>
                <p className="mt-0.5 truncate">{currentUser?.email}</p>
              </div>
            </div>
          </aside>

          {/* Right Tab Content */}
          <div className="lg:col-span-9">
            {/* TAB 1: OVERVIEW & STATS */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* 4 KPI Cards */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-3xl border border-slate-200/85 bg-white p-5 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-500">
                        Tổng người dùng đăng ký
                      </span>
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                        <Users className="h-4.5 w-4.5" />
                      </div>
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-slate-900">
                      {users.length}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {users.filter((u) => u.role === 'admin').length} Admin •{' '}
                      {users.filter((u) => u.role === 'member').length} Thành
                      viên
                    </p>
                  </div>

                  <div className="rounded-3xl border border-slate-200/85 bg-white p-5 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-500">
                        Tổng tệp đã xử lý hôm nay
                      </span>
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-[#E5322D]">
                        <Activity className="h-4.5 w-4.5" />
                      </div>
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-slate-900">
                      {todayFilesCount}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Tổng nhật ký ghi nhận: {activityLogs.length} tác vụ
                    </p>
                  </div>

                  <div className="rounded-3xl border border-slate-200/85 bg-white p-5 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-500">
                        Dung lượng dữ liệu đã xử lý
                      </span>
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                        <HardDrive className="h-4.5 w-4.5" />
                      </div>
                    </div>
                    <p className="mt-3 text-2xl font-extrabold text-slate-900">
                      {formatBytes(totalBytesProcessed)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Xử lý 100% trên trình duyệt người dùng
                    </p>
                  </div>

                  <div className="rounded-3xl border border-slate-200/85 bg-white p-5 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-500">
                        Công cụ phổ biến nhất
                      </span>
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                        <Crown className="h-4.5 w-4.5" />
                      </div>
                    </div>
                    <p className="mt-3 truncate text-lg font-extrabold text-slate-900">
                      {popularToolLabel}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {PDF_TOOLS.length - maintenanceCount}/{PDF_TOOLS.length}{' '}
                      công cụ đang hoạt động
                    </p>
                  </div>
                </div>

                {/* Bar Chart by Tool Group */}
                <div className="rounded-3xl border border-slate-200/85 bg-white p-6 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        Thống kê lượt sử dụng theo nhóm công cụ
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Phân bổ tác vụ thực tế theo các nhóm chức năng chính
                      </p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
                      Tổng: {activityLogs.length} lượt
                    </span>
                  </div>

                  <div className="mt-6 space-y-4">
                    {categoryChartData.map((bar) => (
                      <div key={bar.key} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-slate-700">{bar.label}</span>
                          <span className="text-slate-900">
                            {bar.count} lượt
                          </span>
                        </div>
                        <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{
                              width: `${Math.max(bar.count > 0 ? 8 : 0, bar.percent)}%`,
                            }}
                            transition={{ duration: 0.55, ease: 'easeOut' }}
                            className={cn('h-full rounded-full', bar.color)}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Latest 5 Activities */}
                <div className="rounded-3xl border border-slate-200/85 bg-white p-6 shadow-xs">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-extrabold text-slate-900">
                      Hoạt động xử lý gần đây
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('users')}
                      className="cursor-pointer text-xs font-bold text-[#E5322D] hover:underline"
                    >
                      Xem toàn bộ nhật ký →
                    </button>
                  </div>

                  {activityLogs.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">
                      Chưa có nhật ký hoạt động nào.
                    </p>
                  ) : (
                    <div className="mt-4 divide-y divide-slate-100">
                      {activityLogs.slice(0, 5).map((log) => (
                        <div
                          key={log.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <FileText className="h-4 w-4 text-slate-400" />
                            <div>
                              <span className="font-bold text-slate-900">
                                {log.userName}
                              </span>{' '}
                              <span className="text-slate-500">đã dùng</span>{' '}
                              <span className="font-bold text-[#E5322D]">
                                {log.toolName}
                              </span>{' '}
                              <span className="text-slate-500">
                                ({log.fileName})
                              </span>
                            </div>
                          </div>
                          <span className="text-[11px] font-medium text-slate-400">
                            {formatBytes(log.fileSize)} •{' '}
                            {formatVnTime(log.timestamp)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: SYSTEM LIMITS & GENERAL SETTINGS */}
            {activeTab === 'settings' && (
              <div className="space-y-6">
                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Cài đặt Giới hạn &amp; Hệ thống
                    </h2>
                    <p className="text-xs text-slate-500">
                      {hasUnsavedSettings
                        ? 'Bạn có thay đổi chưa lưu. Nhấn "Lưu cấu hình" để áp dụng ngay lập tức.'
                        : 'Cấu hình hiện tại đang được đồng bộ trực tiếp tới mọi công cụ.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleResetDefaults}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Khôi phục cài đặt mặc định</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveSettings}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#E5322D] px-5 py-2.5 text-xs font-bold text-white shadow-sm shadow-rose-500/25 hover:bg-[#d32823]"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>Lưu cấu hình</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                  <RoleLimitsCard
                    title="Cấu hình dành cho Khách (Guest Limits)"
                    subtitle="Áp dụng cho người dùng truy cập tự do không cần đăng nhập"
                    badgeText="Khách"
                    badgeClass="bg-slate-100 text-slate-700"
                    limits={draftConfig.guestLimits}
                    maxMbCap={200}
                    maxPagesCap={500}
                    maxBatchCap={50}
                    onChange={(next) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        guestLimits: next,
                      }))
                    }
                  />

                  <RoleLimitsCard
                    title="Cấu hình dành cho Thành viên (Member Limits)"
                    subtitle="Hạn mức nâng cao dành cho người dùng đã đăng ký tài khoản"
                    badgeText="Thành viên"
                    badgeClass="bg-indigo-50 text-indigo-700"
                    limits={draftConfig.memberLimits}
                    maxMbCap={500}
                    maxPagesCap={2000}
                    maxBatchCap={100}
                    onChange={(next) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        memberLimits: next,
                      }))
                    }
                  />
                </div>

                {/* General Site Settings & Homepage Banner */}
                <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs">
                  <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
                    <Settings className="h-5 w-5 text-[#E5322D]" />
                    <div>
                      <h3 className="text-base font-extrabold text-slate-900">
                        Cài đặt Chung &amp; Banner Trang chủ
                      </h3>
                      <p className="text-xs text-slate-500">
                        Tùy chỉnh tên thương hiệu, slogan Hero và thông báo trên
                        Trang chủ
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-slate-700">
                        Tên website
                      </label>
                      <input
                        type="text"
                        value={draftConfig.siteSettings.siteName}
                        onChange={(e) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            siteSettings: {
                              ...prev.siteSettings,
                              siteName: e.target.value,
                            },
                          }))
                        }
                        className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#E5322D] focus:bg-white"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-slate-700">
                        Kiểu màu Banner thông báo
                      </label>
                      <select
                        value={draftConfig.siteSettings.bannerTone}
                        onChange={(e) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            siteSettings: {
                              ...prev.siteSettings,
                              bannerTone: e.target.value as BannerTone,
                            },
                          }))
                        }
                        className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#E5322D] focus:bg-white"
                      >
                        <option value="promo">Khuyến mãi (Đỏ hồng)</option>
                        <option value="info">Thông tin (Xanh dương)</option>
                        <option value="warning">
                          Cảnh báo bảo trì (Vàng cam)
                        </option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="mb-1.5 block text-xs font-bold text-slate-700">
                        Câu khẩu hiệu (Slogan trên Trang chủ)
                      </label>
                      <textarea
                        rows={2}
                        value={draftConfig.siteSettings.slogan}
                        onChange={(e) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            siteSettings: {
                              ...prev.siteSettings,
                              slogan: e.target.value,
                            },
                          }))
                        }
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-sm text-slate-900 outline-none focus:border-[#E5322D] focus:bg-white"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <div className="mb-2 flex items-center justify-between">
                        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700">
                          <Megaphone className="h-4 w-4 text-[#E5322D]" />
                          <span>Hiển thị Banner thông báo trên Trang chủ</span>
                        </label>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={draftConfig.siteSettings.bannerEnabled}
                          onClick={() =>
                            setDraftConfig((prev) => ({
                              ...prev,
                              siteSettings: {
                                ...prev.siteSettings,
                                bannerEnabled: !prev.siteSettings.bannerEnabled,
                              },
                            }))
                          }
                          className={cn(
                            'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors',
                            draftConfig.siteSettings.bannerEnabled
                              ? 'bg-[#E5322D]'
                              : 'bg-slate-300'
                          )}
                        >
                          <span
                            className={cn(
                              'inline-block h-4.5 w-4.5 rounded-full bg-white shadow-xs transition-transform',
                              draftConfig.siteSettings.bannerEnabled
                                ? 'translate-x-5.5'
                                : 'translate-x-1'
                            )}
                          />
                        </button>
                      </div>

                      <input
                        type="text"
                        value={draftConfig.siteSettings.bannerText}
                        onChange={(e) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            siteSettings: {
                              ...prev.siteSettings,
                              bannerText: e.target.value,
                            },
                          }))
                        }
                        placeholder="Nhập nội dung thông báo hiển thị ở đầu Trang chủ..."
                        className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm text-slate-900 outline-none focus:border-[#E5322D] focus:bg-white"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: TOOL MANAGEMENT */}
            {activeTab === 'tools' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Quản lý {PDF_TOOLS.length} Công cụ PDF &amp; Chỉnh sửa ảnh
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Đang hoạt động:{' '}
                      <strong className="text-emerald-700">
                        {PDF_TOOLS.length - maintenanceCount}
                      </strong>{' '}
                      • Bảo trì:{' '}
                      <strong className="text-amber-700">
                        {maintenanceCount}
                      </strong>{' '}
                      • Chỉ Thành viên:{' '}
                      <strong className="text-indigo-700">
                        {memberOnlyCount}
                      </strong>
                    </p>
                  </div>

                  <div className="relative w-full sm:w-72">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={toolSearch}
                      onChange={(e) => setToolSearch(e.target.value)}
                      placeholder="Lọc công cụ theo tên..."
                      className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs font-medium text-slate-900 outline-none focus:border-[#E5322D] focus:bg-white"
                    />
                  </div>
                </div>

                <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-xs">
                  <div className="divide-y divide-slate-100">
                    {filteredTools.map((tool) => {
                      const cfg = getToolConfig(tool.id);
                      return (
                        <div
                          key={tool.id}
                          className="flex flex-col justify-between gap-4 p-4 transition-colors hover:bg-slate-50/60 sm:flex-row sm:items-center sm:px-6"
                        >
                          <div className="flex min-w-0 items-center gap-3.5">
                            <div
                              className={cn(
                                'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl',
                                tool.iconBg,
                                tool.iconText
                              )}
                            >
                              <ToolIcon
                                name={tool.iconName}
                                className="h-5 w-5"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-extrabold text-slate-900">
                                  {tool.name}
                                </p>
                                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                                  {tool.categoryLabel}
                                </span>
                                {!cfg.enabled && (
                                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                    Đang bảo trì
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 truncate text-xs text-slate-500">
                                {tool.route}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 sm:shrink-0">
                            {/* Badge selector */}
                            <select
                              aria-label={`Nhãn hiển thị của ${tool.name}`}
                              value={cfg.badge}
                              onChange={(e) => {
                                updateToolConfig(tool.id, {
                                  badge: e.target.value as ToolBadgeType,
                                });
                                showToast(
                                  `Đã cập nhật nhãn cho "${tool.name}".`
                                );
                              }}
                              className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 outline-none focus:border-[#E5322D]"
                            >
                              {BADGE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  Nhãn: {opt.label}
                                </option>
                              ))}
                            </select>

                            {/* Active / Maintenance Toggle */}
                            <button
                              type="button"
                              role="switch"
                              aria-checked={cfg.enabled}
                              aria-label={`Bật tắt bảo trì cho ${tool.name}`}
                              onClick={() => {
                                updateToolConfig(tool.id, {
                                  enabled: !cfg.enabled,
                                });
                                showToast(
                                  !cfg.enabled
                                    ? `Đã mở hoạt động lại công cụ "${tool.name}".`
                                    : `Đã chuyển "${tool.name}" sang trạng thái Đang bảo trì.`
                                );
                              }}
                              className={cn(
                                'inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors',
                                cfg.enabled
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              )}
                            >
                              <span
                                className={cn(
                                  'h-2 w-2 rounded-full',
                                  cfg.enabled
                                    ? 'bg-emerald-500'
                                    : 'bg-amber-500'
                                )}
                              />
                              <span>
                                {cfg.enabled ? 'Hoạt động' : 'Bảo trì'}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: USERS & ACTIVITY LOGS */}
            {activeTab === 'users' && (
              <div className="space-y-6">
                {/* Users Table */}
                <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        Danh sách tài khoản ({users.length})
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Thay đổi vai trò hoặc khóa/mở khóa quyền đăng nhập của
                        người dùng
                      </p>
                    </div>
                  </div>

                  {userActionError && (
                    <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                      {userActionError}
                    </div>
                  )}

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                          <th className="py-3 pr-4">Người dùng</th>
                          <th className="py-3 pr-4">Vai trò</th>
                          <th className="py-3 pr-4">Ngày tạo</th>
                          <th className="py-3 pr-4">Số lượt dùng</th>
                          <th className="py-3 pr-4">Trạng thái</th>
                          <th className="py-3 text-right">Hành động</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {users.map((user) => {
                          const isSelf = currentUser?.id === user.id;
                          const usedToday = user.dailyUses[todayKey] ?? 0;
                          return (
                            <tr key={user.id} className="hover:bg-slate-50/70">
                              <td className="py-3.5 pr-4">
                                <p className="font-bold text-slate-900">
                                  {user.name}{' '}
                                  {isSelf && (
                                    <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                                      Bạn
                                    </span>
                                  )}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {user.email}
                                </p>
                              </td>
                              <td className="py-3.5 pr-4">
                                <select
                                  aria-label={`Vai trò của ${user.name}`}
                                  disabled={isSelf}
                                  value={user.role}
                                  onChange={async (e) => {
                                    const res = await updateUserRole(
                                      user.id,
                                      e.target.value as 'member' | 'admin'
                                    );
                                    if (!res.ok) {
                                      setUserActionError(
                                        res.message ?? 'Thao tác thất bại.'
                                      );
                                    } else {
                                      setUserActionError(null);
                                      showToast(
                                        `Đã cập nhật vai trò cho ${user.name}.`
                                      );
                                    }
                                  }}
                                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 font-bold text-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  <option value="member">Thành viên</option>
                                  <option value="admin">Quản trị viên</option>
                                </select>
                              </td>
                              <td className="py-3.5 pr-4 text-slate-500">
                                {new Date(user.createdAt).toLocaleDateString(
                                  'vi-VN'
                                )}
                              </td>
                              <td className="py-3.5 pr-4 font-semibold text-slate-700">
                                {user.totalUses} tổng ({usedToday} hôm nay)
                              </td>
                              <td className="py-3.5 pr-4">
                                <span
                                  className={cn(
                                    'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                                    user.status === 'active'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-rose-100 text-[#E5322D]'
                                  )}
                                >
                                  {user.status === 'active'
                                    ? 'Hoạt động'
                                    : 'Bị khóa'}
                                </span>
                              </td>
                              <td className="py-3.5 text-right">
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  onClick={async () => {
                                    const res = await toggleUserLock(user.id);
                                    if (!res.ok) {
                                      setUserActionError(
                                        res.message ?? 'Thao tác thất bại.'
                                      );
                                    } else {
                                      setUserActionError(null);
                                      showToast(
                                        user.status === 'active'
                                          ? `Đã khóa tài khoản ${user.email}.`
                                          : `Đã mở khóa tài khoản ${user.email}.`
                                      );
                                    }
                                  }}
                                  className={cn(
                                    'inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45',
                                    user.status === 'active'
                                      ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                      : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  )}
                                >
                                  {user.status === 'active' ? (
                                    <>
                                      <Lock className="h-3 w-3" />
                                      <span>Khóa</span>
                                    </>
                                  ) : (
                                    <>
                                      <Unlock className="h-3 w-3" />
                                      <span>Mở khóa</span>
                                    </>
                                  )}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* System-wide Activity Logs */}
                <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Database className="h-5 w-5 text-[#E5322D]" />
                      <div>
                        <h2 className="text-base font-extrabold text-slate-900">
                          Nhật ký hoạt động toàn hệ thống ({activityLogs.length})
                        </h2>
                        <p className="text-xs text-slate-500">
                          Theo dõi các tác vụ xử lý PDF gần đây của Khách và
                          Thành viên
                        </p>
                      </div>
                    </div>

                    {activityLogs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          clearActivityLogs();
                          showToast('Đã xóa toàn bộ nhật ký hoạt động.');
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-[#E5322D] hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Xóa nhật ký</span>
                      </button>
                    )}
                  </div>

                  {activityLogs.length === 0 ? (
                    <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center text-xs text-slate-500">
                      Nhật ký hoạt động đang trống. Khi có người dùng xử lý tệp
                      PDF, thông tin sẽ hiển thị tại đây.
                    </div>
                  ) : (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full min-w-[680px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                            <th className="py-3 pr-4">Người dùng / Khách</th>
                            <th className="py-3 pr-4">Công cụ</th>
                            <th className="py-3 pr-4">Tên tệp</th>
                            <th className="py-3 pr-4">Dung lượng</th>
                            <th className="py-3 text-right">Thời gian</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activityLogs.map((log) => (
                            <tr key={log.id} className="hover:bg-slate-50/70">
                              <td className="py-3 pr-4">
                                <span className="font-bold text-slate-900">
                                  {log.userName}
                                </span>
                                <span
                                  className={cn(
                                    'ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold',
                                    log.role === 'admin'
                                      ? 'bg-rose-50 text-[#E5322D]'
                                      : log.role === 'member'
                                        ? 'bg-indigo-50 text-indigo-700'
                                        : 'bg-slate-100 text-slate-600'
                                  )}
                                >
                                  {log.role === 'admin'
                                    ? 'Admin'
                                    : log.role === 'member'
                                      ? 'Thành viên'
                                      : 'Khách'}
                                </span>
                              </td>
                              <td className="py-3 pr-4 font-bold text-slate-800">
                                {log.toolName}
                              </td>
                              <td className="max-w-[220px] truncate py-3 pr-4 text-slate-600">
                                {log.fileName}
                              </td>
                              <td className="py-3 pr-4 font-medium text-slate-700">
                                {formatBytes(log.fileSize)}
                              </td>
                              <td className="py-3 text-right text-slate-500">
                                {formatVnTime(log.timestamp)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
