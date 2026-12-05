import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronDown,
  ShieldCheck,
  Menu,
  X,
  LayoutGrid,
  ArrowRight,
  ArrowLeftRight,
} from 'lucide-react';
import { PDF_TOOLS, TOOL_CATEGORIES } from '../data/tools';
import { cn } from '../utils/cn';
import { ToolIcon } from './ToolIcon';

const CONVERT_TO_PDF = PDF_TOOLS.filter((t) => t.convertGroup === 'to-pdf');
const CONVERT_FROM_PDF = PDF_TOOLS.filter((t) => t.convertGroup === 'from-pdf');
const CONVERT_ROUTES = new Set([
  '/chuyen-doi-pdf',
  ...CONVERT_TO_PDF.map((t) => t.route),
  ...CONVERT_FROM_PDF.map((t) => t.route),
]);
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
  { id: 'organize', label: 'Tổ chức trang', to: '/sap-xep-pdf' },
  { id: 'compress', label: 'Nén PDF', to: '/nen-pdf' },
] as const;

export function Navbar() {
  const location = useLocation();
  const [megaOpen, setMegaOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const allToolsRef = useRef<HTMLDivElement>(null);
  const convertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMegaOpen(false);
    setConvertOpen(false);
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
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMegaOpen(false);
        setConvertOpen(false);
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
  const isSecurityActive = SECURITY_ROUTES.has(location.pathname);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Left: Logo + All Tools Dropdown */}
        <div className="flex shrink-0 items-center gap-3">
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
            <div className="flex items-center gap-1.5">
              <span className="text-[17px] font-extrabold tracking-tight text-slate-900">
                PDF <span className="text-[#E5322D]">VIỆT</span>
              </span>
              <span className="inline-flex items-center rounded-md bg-gradient-to-r from-[#E5322D] to-[#F43F5E] px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white shadow-xs">
                PRO
              </span>
            </div>
          </Link>

          {/* All Tools Mega Dropdown */}
          <div ref={allToolsRef} className="relative hidden md:block">
            <button
              type="button"
              onClick={() => {
                setMegaOpen((o) => !o);
                setConvertOpen(false);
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
                        Hệ sinh thái PDF VIỆT PRO
                      </p>
                      <p className="text-sm font-bold text-slate-900">
                        18 công cụ xử lý, chuyển đổi &amp; bảo mật PDF toàn diện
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
                            {items.map((tool) => (
                              <Link
                                key={tool.id}
                                to={tool.route}
                                className="group flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 transition-colors hover:bg-slate-50"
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
                                {tool.badge && (
                                  <span
                                    className={cn(
                                      'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold',
                                      tool.available
                                        ? tool.badge === 'Mới'
                                          ? 'bg-emerald-50 text-emerald-700'
                                          : 'bg-rose-50 text-[#E5322D]'
                                        : 'bg-slate-100 text-slate-500'
                                    )}
                                  >
                                    {tool.badge}
                                  </span>
                                )}
                              </Link>
                            ))}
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
                  'relative whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-medium transition-colors 2xl:px-3.5 2xl:text-[13px]',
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
              }}
              aria-expanded={convertOpen}
              className={cn(
                'relative flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-medium transition-colors 2xl:px-3.5 2xl:text-[13px]',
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
                  className="absolute top-full left-1/2 z-50 mt-3 w-[560px] -translate-x-1/2 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.18)]"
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
                    {/* Left Column: CHUYỂN SANG PDF */}
                    <div>
                      <p className="mb-2 px-2 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                        CHUYỂN SANG PDF
                      </p>
                      <div className="space-y-1">
                        {CONVERT_TO_PDF.map((tool) => (
                          <Link
                            key={tool.id}
                            to={tool.route}
                            className={cn(
                              'group flex items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors hover:bg-slate-50',
                              location.pathname === tool.route && 'bg-rose-50/70'
                            )}
                          >
                            <div
                              className={cn(
                                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105',
                                tool.iconBg,
                                tool.iconText
                              )}
                            >
                              <ToolIcon name={tool.iconName} className="h-4 w-4" />
                            </div>
                            <span className="text-xs font-bold text-slate-800 group-hover:text-[#E5322D]">
                              {tool.name}
                            </span>
                          </Link>
                        ))}
                      </div>
                    </div>

                    {/* Right Column: CHUYỂN ĐỔI TỪ PDF */}
                    <div>
                      <p className="mb-2 px-2 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                        CHUYỂN ĐỔI TỪ PDF
                      </p>
                      <div className="space-y-1">
                        {CONVERT_FROM_PDF.map((tool) => (
                          <Link
                            key={tool.id}
                            to={tool.route}
                            className={cn(
                              'group flex items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors hover:bg-slate-50',
                              location.pathname === tool.route && 'bg-rose-50/70'
                            )}
                          >
                            <div
                              className={cn(
                                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105',
                                tool.iconBg,
                                tool.iconText
                              )}
                            >
                              <ToolIcon name={tool.iconName} className="h-4 w-4" />
                            </div>
                            <span className="text-xs font-bold text-slate-800 group-hover:text-[#E5322D]">
                              {tool.name}
                            </span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <Link
            to="/bao-mat-pdf"
            className={cn(
              'relative whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-medium transition-colors 2xl:px-3.5 2xl:text-[13px]',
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

        {/* Right: Security Status + Mobile Toggle */}
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-emerald-200/80 bg-emerald-50/75 px-3 py-1.5 text-xs font-medium text-emerald-800">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <ShieldCheck className="hidden h-3.5 w-3.5 shrink-0 text-emerald-600 sm:block" />
            <span className="hidden 2xl:inline">
              Xử lý trực tiếp trên trình duyệt • An toàn &amp; Tốc độ cao
            </span>
            <span className="hidden sm:inline xl:hidden">
              Xử lý trực tiếp • Bảo mật
            </span>
            <span className="hidden xl:inline 2xl:hidden">Bảo mật cục bộ</span>
            <span className="sm:hidden">Bảo mật</span>
          </div>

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
            <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-3">
              {[
                ...QUICK_LINKS,
                { id: 'convert', label: 'Chuyển đổi PDF (10)', to: '/chuyen-doi-pdf' },
                { id: 'security', label: 'Bảo mật PDF', to: '/bao-mat-pdf' },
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
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
