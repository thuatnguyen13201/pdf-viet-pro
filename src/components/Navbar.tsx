import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronDown,
  Menu,
  X,
  LayoutGrid,
  ArrowRight,
  ArrowLeftRight,
  LogIn,
  UserPlus,
  User,
  History,
  Settings,
  LogOut,
  ShieldCheck,
  Crown,
  Wrench,
  Lock,
} from 'lucide-react';
import { PDF_TOOLS, TOOL_CATEGORIES } from '../data/tools';
import { useAuth } from '../context/AuthContext';
import { useSystemConfig } from '../context/SystemConfigContext';
import { cn } from '../utils/cn';
import { ToolIcon } from './ToolIcon';

const CONVERT_TO_PDF = PDF_TOOLS.filter((t) => t.convertGroup === 'to-pdf');
const CONVERT_FROM_PDF = PDF_TOOLS.filter((t) => t.convertGroup === 'from-pdf');
const IMAGE_STUDIO_TOOLS = PDF_TOOLS.filter(
  (t) => t.category === 'image-studio'
);
const CONVERT_ROUTES = new Set([
  '/chuyen-doi-pdf',
  ...CONVERT_TO_PDF.map((t) => t.route),
  ...CONVERT_FROM_PDF.map((t) => t.route),
]);
const IMAGE_STUDIO_ROUTES = new Set(IMAGE_STUDIO_TOOLS.map((t) => t.route));
const SECURITY_ROUTES = new Set([
  '/bao-mat-pdf',
  '/danh-so-trang',
  '/chen-watermark',
  '/ky-ten-pdf',
  '/bao-ve-pdf',
]);

const QUICK_LINKS = [
  { id: 'home', label: 'Trang chủ', to: '/' },
  { id: 'merge', label: 'Gộp PDF', to: '/gop-pdf' },
  { id: 'split', label: 'Cắt PDF', to: '/cat-pdf' },
  { id: 'compress', label: 'Nén PDF', to: '/nen-pdf' },
] as const;

export function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { config, getToolConfig, getToolDisplayBadge } = useSystemConfig();
  const {
    currentUser,
    role,
    dailyLimit,
    remainingDailyUses,
    openAuthModal,
    openAccountModal,
    logout,
  } = useAuth();

  const [megaOpen, setMegaOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [imageStudioOpen, setImageStudioOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const allToolsRef = useRef<HTMLDivElement>(null);
  const convertRef = useRef<HTMLDivElement>(null);
  const imageStudioRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMegaOpen(false);
    setConvertOpen(false);
    setImageStudioOpen(false);
    setUserMenuOpen(false);
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (allToolsRef.current && !allToolsRef.current.contains(target)) {
        setMegaOpen(false);
      }
      if (convertRef.current && !convertRef.current.contains(target)) {
        setConvertOpen(false);
      }
      if (
        imageStudioRef.current &&
        !imageStudioRef.current.contains(target)
      ) {
        setImageStudioOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setUserMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMegaOpen(false);
        setConvertOpen(false);
        setImageStudioOpen(false);
        setUserMenuOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const groupedCategories = TOOL_CATEGORIES.filter((c) => c.id !== 'all');
  const isConvertActive = CONVERT_ROUTES.has(location.pathname);
  const isImageStudioActive = IMAGE_STUDIO_ROUTES.has(location.pathname);
  const isSecurityActive = SECURITY_ROUTES.has(location.pathname);

  const siteName = config.siteSettings.siteName.trim() || 'PDF VIỆT PRO';
  const isDefaultBrand = siteName.toUpperCase() === 'PDF VIỆT PRO';

  const initials =
    currentUser?.name
      .split(' ')
      .filter(Boolean)
      .slice(-2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'TV';

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-2 px-4 sm:px-5 lg:px-6 2xl:px-8">
        {/* Left: Logo + All Tools Dropdown */}
        <div className="flex shrink-0 items-center gap-2">
          <Link
            to="/"
            className="group flex shrink-0 items-center gap-2.5 whitespace-nowrap focus:outline-none"
          >
            <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#E5322D] to-[#F43F5E] shadow-sm shadow-rose-500/25 transition-transform duration-200 group-hover:scale-105">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="h-5 w-5 text-white"
                aria-hidden="true"
              >
                <path
                  d="M7 3.5h6.5L18.5 8.5V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Z"
                  fill="currentColor"
                  fillOpacity="0.95"
                />
                <path
                  d="M13.5 3.5v5h5"
                  stroke="#E5322D"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M8.5 13.5h7"
                  stroke="#E5322D"
                  strokeWidth="1.8"
                  strokeDasharray="2 2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            {isDefaultBrand ? (
              <div className="flex items-center gap-1.5">
                <span className="text-[17px] font-extrabold tracking-tight text-slate-900">
                  PDF <span className="text-[#E5322D]">VIỆT</span>
                </span>
                <span className="inline-flex items-center rounded-md bg-gradient-to-r from-[#E5322D] to-[#F43F5E] px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white shadow-xs">
                  PRO
                </span>
              </div>
            ) : (
              <span className="max-w-[170px] truncate text-[16px] font-extrabold tracking-tight text-slate-900">
                {siteName}
              </span>
            )}
          </Link>

          {/* All Tools Mega Dropdown */}
          <div ref={allToolsRef} className="relative hidden md:block">
            <button
              type="button"
              onClick={() => {
                setMegaOpen((o) => !o);
                setConvertOpen(false);
                setImageStudioOpen(false);
                setUserMenuOpen(false);
              }}
              aria-expanded={megaOpen}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all',
                megaOpen
                  ? 'border-rose-200 bg-rose-50 text-[#E5322D]'
                  : 'border-slate-200/80 bg-slate-50/80 text-slate-700 hover:border-slate-300 hover:bg-white'
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5 text-[#E5322D]" />
              <span>Tất cả công cụ</span>
              <ChevronDown
                className={cn(
                  'h-3.5 w-3.5 transition-transform duration-200',
                  megaOpen && 'rotate-180'
                )}
              />
            </button>

            <AnimatePresence>
              {megaOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.98 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="absolute top-full left-0 z-50 mt-2.5 w-[740px] rounded-3xl border border-slate-200/90 bg-white p-5 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.16)]"
                >
                  <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        Hệ sinh thái {siteName}
                      </p>
                      <p className="text-sm font-bold text-slate-900">
                        {PDF_TOOLS.length} công cụ xử lý PDF &amp; Chỉnh sửa ảnh
                        toàn diện
                      </p>
                    </div>
                    <Link
                      to="/"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#E5322D] hover:underline"
                    >
                      <span>Xem trang chủ</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    {groupedCategories.map((cat) => {
                      const items = PDF_TOOLS.filter(
                        (t) => t.category === cat.id
                      );
                      return (
                        <div key={cat.id} className="space-y-1">
                          <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            {cat.label}
                          </p>
                          <div className="space-y-0.5">
                            {items.map((tool) => {
                              const cfg = getToolConfig(tool.id);
                              const dynBadge = getToolDisplayBadge(tool);
                              return (
                                <Link
                                  key={tool.id}
                                  to={tool.route}
                                  className={cn(
                                    'group flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 transition-colors hover:bg-slate-50',
                                    !cfg.enabled && 'opacity-65'
                                  )}
                                >
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <div
                                      className={cn(
                                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105',
                                        tool.iconBg,
                                        tool.iconText
                                      )}
                                    >
                                      <ToolIcon
                                        name={tool.iconName}
                                        className="h-3.5 w-3.5"
                                      />
                                    </div>
                                    <span className="truncate text-xs font-bold text-slate-800 group-hover:text-[#E5322D]">
                                      {tool.name}
                                    </span>
                                  </div>

                                  {!cfg.enabled ? (
                                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                      <Wrench className="h-2.5 w-2.5" />
                                      Đang bảo trì
                                    </span>
                                  ) : (
                                    dynBadge && (
                                      <span
                                        className={cn(
                                          'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold',
                                          dynBadge.type === 'new' &&
                                            'bg-emerald-50 text-emerald-700',
                                          dynBadge.type === 'ai-new' &&
                                            'bg-sky-50 text-sky-700',
                                          dynBadge.type === 'utility' &&
                                            'bg-amber-50 text-amber-800',
                                          dynBadge.type === 'popular' &&
                                            'bg-rose-50 text-[#E5322D]',
                                          dynBadge.type === 'member-only' &&
                                            'bg-indigo-50 text-indigo-700'
                                        )}
                                      >
                                        {dynBadge.type === 'member-only'
                                          ? 'Thành viên'
                                          : dynBadge.label}
                                      </span>
                                    )
                                  )}
                                </Link>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Center: Quick Nav Tabs + Dedicated 2-Column CHUYỂN ĐỔI PDF Mega-Menu */}
        <nav
          aria-label="Điều hướng chính"
          className="hidden items-center gap-0.5 rounded-full border border-slate-200/80 bg-slate-100/75 p-1 xl:flex"
        >
          {QUICK_LINKS.map((tab) => {
            const isActive = location.pathname === tab.to;
            return (
              <Link
                key={tab.id}
                to={tab.to}
                className={cn(
                  'relative whitespace-nowrap rounded-full px-2 py-1.5 text-xs font-medium transition-colors 2xl:px-3 2xl:text-[13px]',
                  tab.id === 'home' && 'hidden 2xl:inline-flex',
                  isActive
                    ? 'font-semibold text-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="global-nav-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full bg-white shadow-xs ring-1 ring-slate-200/70"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  {isActive && tab.to !== '/' && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#E5322D]" />
                  )}
                  {tab.label}
                </span>
              </Link>
            );
          })}

          {/* Dedicated 2-Column CHUYỂN ĐỔI PDF Mega-Menu Trigger */}
          <div ref={convertRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setConvertOpen((o) => !o);
                setMegaOpen(false);
                setImageStudioOpen(false);
                setUserMenuOpen(false);
              }}
              aria-expanded={convertOpen}
              className={cn(
                'relative flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-2 py-1.5 text-xs font-medium transition-colors 2xl:px-3 2xl:text-[13px]',
                isConvertActive || convertOpen
                  ? 'font-semibold text-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              {isConvertActive && (
                <motion.span
                  layoutId="global-nav-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-full bg-white shadow-xs ring-1 ring-slate-200/70"
                />
              )}
              <span className="relative z-10 flex items-center gap-1">
                {isConvertActive && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#E5322D]" />
                )}
                <span>Chuyển đổi PDF</span>
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 transition-transform duration-200',
                    convertOpen && 'rotate-180'
                  )}
                />
              </span>
            </button>

            <AnimatePresence>
              {convertOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.98 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="absolute top-full left-1/2 z-50 mt-3 w-[580px] -translate-x-1/2 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.18)]"
                >
                  <div className="mb-3.5 flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-[#E5322D]">
                        <ArrowLeftRight className="h-4 w-4" />
                      </span>
                      <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                        CHUYỂN ĐỔI PDF (10 CÔNG CỤ)
                      </span>
                    </div>
                    <Link
                      to="/chuyen-doi-pdf"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#E5322D] hover:underline"
                    >
                      <span>Trang tổng hợp</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  <div className="grid grid-cols-2 gap-5">
                    <div>
                      <p className="mb-2 px-2 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                        CHUYỂN SANG PDF
                      </p>
                      <div className="space-y-1">
                        {CONVERT_TO_PDF.map((tool) => {
                          const cfg = getToolConfig(tool.id);
                          const badge = getToolDisplayBadge(tool);
                          return (
                            <Link
                              key={tool.id}
                              to={tool.route}
                              className={cn(
                                'group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition-colors hover:bg-slate-50',
                                location.pathname === tool.route && 'bg-rose-50/70',
                                !cfg.enabled && 'opacity-65'
                              )}
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <div
                                  className={cn(
                                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105',
                                    tool.iconBg,
                                    tool.iconText
                                  )}
                                >
                                  <ToolIcon
                                    name={tool.iconName}
                                    className="h-4 w-4"
                                  />
                                </div>
                                <span className="truncate text-xs font-bold text-slate-800 group-hover:text-[#E5322D]">
                                  {tool.name}
                                </span>
                              </div>
                              {!cfg.enabled ? (
                                <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                                  Bảo trì
                                </span>
                              ) : (
                                badge?.type === 'member-only' && (
                                  <Lock className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                                )
                              )}
                            </Link>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 px-2 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                        CHUYỂN ĐỔI TỪ PDF
                      </p>
                      <div className="space-y-1">
                        {CONVERT_FROM_PDF.map((tool) => {
                          const cfg = getToolConfig(tool.id);
                          const badge = getToolDisplayBadge(tool);
                          return (
                            <Link
                              key={tool.id}
                              to={tool.route}
                              className={cn(
                                'group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition-colors hover:bg-slate-50',
                                location.pathname === tool.route && 'bg-rose-50/70',
                                !cfg.enabled && 'opacity-65'
                              )}
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <div
                                  className={cn(
                                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105',
                                    tool.iconBg,
                                    tool.iconText
                                  )}
                                >
                                  <ToolIcon
                                    name={tool.iconName}
                                    className="h-4 w-4"
                                  />
                                </div>
                                <span className="truncate text-xs font-bold text-slate-800 group-hover:text-[#E5322D]">
                                  {tool.name}
                                </span>
                              </div>
                              {!cfg.enabled ? (
                                <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                                  Bảo trì
                                </span>
                              ) : (
                                badge?.type === 'member-only' && (
                                  <Lock className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                                )
                              )}
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* CHỈNH SỬA ẢNH Dropdown (Image Studio) */}
          <div ref={imageStudioRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setImageStudioOpen((o) => !o);
                setConvertOpen(false);
                setMegaOpen(false);
                setUserMenuOpen(false);
              }}
              aria-expanded={imageStudioOpen}
              className={cn(
                'relative flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-2 py-1.5 text-xs font-medium transition-colors 2xl:px-3 2xl:text-[13px]',
                isImageStudioActive || imageStudioOpen
                  ? 'font-semibold text-slate-900'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              {isImageStudioActive && (
                <motion.span
                  layoutId="global-nav-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-full bg-white shadow-xs ring-1 ring-slate-200/70"
                />
              )}
              <span className="relative z-10 flex items-center gap-1">
                {isImageStudioActive && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#E5322D]" />
                )}
                <span>Chỉnh sửa ảnh</span>
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 transition-transform duration-200',
                    imageStudioOpen && 'rotate-180'
                  )}
                />
              </span>
            </button>

            <AnimatePresence>
              {imageStudioOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.98 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="absolute top-full left-1/2 z-50 mt-3 w-[340px] -translate-x-1/2 rounded-3xl border border-slate-200/90 bg-white p-4 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.18)]"
                >
                  <div className="mb-2.5 border-b border-slate-100 pb-2.5 px-1">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                      CHỈNH SỬA ẢNH (IMAGE STUDIO)
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-700">
                      Xử lý ảnh &amp; chữ ký trực tiếp trên trình duyệt
                    </p>
                  </div>
                  <div className="space-y-1">
                    {IMAGE_STUDIO_TOOLS.map((tool) => {
                      const cfg = getToolConfig(tool.id);
                      const badge = getToolDisplayBadge(tool);
                      return (
                        <Link
                          key={tool.id}
                          to={tool.route}
                          className={cn(
                            'group flex items-center justify-between gap-2.5 rounded-2xl px-2.5 py-2.5 transition-colors hover:bg-slate-50',
                            location.pathname === tool.route && 'bg-rose-50/70',
                            !cfg.enabled && 'opacity-65'
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div
                              className={cn(
                                'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-105',
                                tool.iconBg,
                                tool.iconText
                              )}
                            >
                              <ToolIcon name={tool.iconName} className="h-4.5 w-4.5" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-slate-900 group-hover:text-[#E5322D]">
                                {tool.name}
                              </p>
                              <p className="truncate text-[11px] text-slate-500">
                                {tool.highlights?.[0]}
                              </p>
                            </div>
                          </div>

                          {!cfg.enabled ? (
                            <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Bảo trì
                            </span>
                          ) : (
                            badge && (
                              <span
                                className={cn(
                                  'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold',
                                  badge.type === 'ai-new' &&
                                    'bg-sky-50 text-sky-700',
                                  badge.type === 'utility' &&
                                    'bg-amber-50 text-amber-800',
                                  badge.type === 'member-only' &&
                                    'bg-indigo-50 text-indigo-700',
                                  badge.type === 'new' &&
                                    'bg-emerald-50 text-emerald-700',
                                  badge.type === 'popular' &&
                                    'bg-rose-50 text-[#E5322D]'
                                )}
                              >
                                {badge.type === 'member-only'
                                  ? 'Thành viên'
                                  : badge.label}
                              </span>
                            )
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <Link
            to="/bao-mat-pdf"
            className={cn(
              'relative whitespace-nowrap rounded-full px-2 py-1.5 text-xs font-medium transition-colors 2xl:px-3 2xl:text-[13px]',
              isSecurityActive
                ? 'font-semibold text-slate-900'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            {isSecurityActive && (
              <motion.span
                layoutId="global-nav-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-full bg-white shadow-xs ring-1 ring-slate-200/70"
              />
            )}
            <span className="relative z-10 flex items-center gap-1.5">
              {isSecurityActive && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#E5322D]" />
              )}
              Bảo mật PDF
            </span>
          </Link>
        </nav>

        {/* Right: Guest Quota + Auth / User Dropdown + Mobile Toggle */}
        <div className="flex shrink-0 items-center gap-1.5 2xl:gap-2">
          {role === 'guest' ? (
            <>
              {/* Guest Daily Quota Badge */}
              <div
                className={cn(
                  'hidden items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-1 text-[11px] font-semibold sm:flex 2xl:px-2.5 2xl:py-1.5 2xl:text-xs',
                  remainingDailyUses === 0
                    ? 'border-rose-200 bg-rose-50 text-[#E5322D]'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
                )}
              >
                <span
                  className={cn(
                    'h-2 w-2 shrink-0 rounded-full',
                    remainingDailyUses === 0 ? 'bg-[#E5322D]' : 'bg-emerald-500'
                  )}
                />
                {dailyLimit === null ? (
                  <span>Khách: Không giới hạn</span>
                ) : (
                  <>
                    <span className="hidden 2xl:inline">
                      Khách: Còn {remainingDailyUses}/{dailyLimit} lượt hôm nay
                    </span>
                    <span className="2xl:hidden">
                      Khách: {remainingDailyUses}/{dailyLimit} lượt
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="hidden cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 sm:inline-flex 2xl:px-3"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Đăng nhập</span>
              </button>

              <button
                type="button"
                onClick={() => openAuthModal('register')}
                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl bg-[#E5322D] px-2.5 py-1.5 text-xs font-bold text-white shadow-xs shadow-rose-500/20 transition-colors hover:bg-[#d32823] 2xl:px-3"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Đăng ký</span>
              </button>
            </>
          ) : (
            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen((o) => !o);
                  setMegaOpen(false);
                  setConvertOpen(false);
                }}
                aria-expanded={userMenuOpen}
                className="flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-2xl border border-slate-200/90 bg-white py-1 pr-2.5 pl-1.5 shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50"
              >
                {currentUser?.avatarUrl ? (
                  <img
                    src={currentUser.avatarUrl}
                    alt={currentUser.name}
                    referrerPolicy="no-referrer"
                    className="h-7 w-7 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
                  />
                ) : (
                  <div
                    className={cn(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-[11px] font-extrabold text-white',
                      role === 'admin'
                        ? 'bg-gradient-to-br from-[#E5322D] to-[#F43F5E]'
                        : 'bg-gradient-to-br from-indigo-600 to-blue-600'
                    )}
                  >
                    {initials}
                  </div>
                )}
                <span className="hidden max-w-[110px] truncate text-xs font-bold text-slate-800 sm:inline">
                  {currentUser?.name}
                </span>
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold',
                    role === 'admin'
                      ? 'bg-rose-50 text-[#E5322D]'
                      : 'bg-indigo-50 text-indigo-700'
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
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 text-slate-400 transition-transform',
                    userMenuOpen && 'rotate-180'
                  )}
                />
              </button>

              <AnimatePresence>
                {userMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ duration: 0.14 }}
                    className="absolute top-full right-0 z-50 mt-2 w-64 rounded-2xl border border-slate-200/90 bg-white p-2 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.2)]"
                  >
                    <div className="border-b border-slate-100 px-3 py-2.5">
                      <p className="truncate text-xs font-extrabold text-slate-900">
                        {currentUser?.name}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {currentUser?.email}
                      </p>
                      <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                        {dailyLimit === null
                          ? 'Hạn mức: Không giới hạn'
                          : `Hôm nay: Còn ${remainingDailyUses}/${dailyLimit} lượt`}
                      </p>
                    </div>

                    <div className="mt-1.5 space-y-0.5">
                      {role === 'admin' && (
                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            navigate('/admin');
                          }}
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl bg-rose-50 px-3 py-2 text-left text-xs font-extrabold text-[#E5322D] transition-colors hover:bg-rose-100"
                        >
                          <Settings className="h-4 w-4" />
                          <span>Trang Quản trị (Admin)</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          openAccountModal('profile');
                        }}
                        className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        <User className="h-4 w-4 text-slate-400" />
                        <span>Hồ sơ cá nhân</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          openAccountModal('history');
                        }}
                        className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        <History className="h-4 w-4 text-slate-400" />
                        <span>Lịch sử tệp</span>
                      </button>
                    </div>

                    <div className="mt-1.5 border-t border-slate-100 pt-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          logout();
                        }}
                        className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-bold text-rose-600 transition-colors hover:bg-rose-50"
                      >
                        <LogOut className="h-4 w-4" />
                        <span>Đăng xuất</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Mở menu điều hướng"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 xl:hidden"
          >
            {mobileOpen ? (
              <X className="h-4.5 w-4.5" />
            ) : (
              <Menu className="h-4.5 w-4.5" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden border-t border-slate-200/80 bg-white xl:hidden"
          >
            <div className="space-y-3 p-4">
              {role === 'guest' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                  <span className="text-xs font-semibold text-slate-700">
                    {dailyLimit === null
                      ? 'Khách: Không giới hạn'
                      : `Khách: Còn ${remainingDailyUses}/${dailyLimit} lượt hôm nay`}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        openAuthModal('login');
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700"
                    >
                      Đăng nhập
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        openAuthModal('register');
                      }}
                      className="rounded-lg bg-[#E5322D] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Đăng ký
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[
                  ...QUICK_LINKS,
                  { id: 'organize', label: 'Tổ chức trang', to: '/sap-xep-pdf' },
                  {
                    id: 'convert',
                    label: 'Chuyển đổi PDF (10)',
                    to: '/chuyen-doi-pdf',
                  },
                  { id: 'security', label: 'Bảo mật PDF', to: '/bao-mat-pdf' },
                  { id: 'sharpen-image', label: 'Làm nét ảnh', to: '/lam-net-anh' },
                  { id: 'remove-bg', label: 'Xóa nền ảnh AI', to: '/xoa-nen-anh' },
                  {
                    id: 'bold-signature',
                    label: 'Làm đậm chữ ký',
                    to: '/lam-dam-chu-ky',
                  },
                ].map((tab) => {
                  const isActive = location.pathname === tab.to;
                  return (
                    <Link
                      key={tab.id}
                      to={tab.to}
                      className={cn(
                        'flex items-center justify-center rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors',
                        isActive
                          ? 'border-rose-200 bg-rose-50 text-[#E5322D]'
                          : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
                      )}
                    >
                      {tab.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
