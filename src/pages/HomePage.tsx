import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Search,
  X,
  FileUp,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Zap,
  Layers,
  AlertCircle,
  Megaphone,
  Wrench,
  Lock,
} from 'lucide-react';
import {
  PDF_TOOLS,
  TOOL_CATEGORIES,
  matchesToolQuery,
  type ToolCategory,
  type ToolDefinition,
} from '../data/tools';
import { usePendingFiles } from '../context/PendingFileContext';
import { useSystemConfig } from '../context/SystemConfigContext';
import { cn } from '../utils/cn';
import { ToolIcon } from '../components/ToolIcon';
import { SmartDropModal } from '../components/SmartDropModal';

export function HomePage() {
  const navigate = useNavigate();
  const { setPendingFiles } = usePendingFiles();
  const { config, getToolConfig, getToolDisplayBadge } = useSystemConfig();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ToolCategory>('all');
  const [isDragging, setIsDragging] = useState(false);
  const [droppedFiles, setDroppedFiles] = useState<File[]>([]);
  const [dropError, setDropError] = useState<string | null>(null);
  const dragDepth = useRef(0);

  const handleIncomingFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const validPdfs = Array.from(fileList).filter(
      (f) =>
        f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (validPdfs.length === 0) {
      setDropError('Vui lòng chỉ chọn hoặc kéo thả tệp định dạng .PDF.');
      return;
    }
    setDropError(null);
    setDroppedFiles(validPdfs);
  };

  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current += 1;
      setIsDragging(true);
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) {
        setIsDragging(false);
      }
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current = 0;
      setIsDragging(false);
      handleIncomingFiles(e.dataTransfer?.files ?? null);
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  const filteredTools = useMemo(() => {
    return PDF_TOOLS.filter((tool) => {
      const catMatch =
        selectedCategory === 'all' || tool.category === selectedCategory;
      const queryMatch = matchesToolQuery(tool, searchQuery);
      return catMatch && queryMatch;
    });
  }, [selectedCategory, searchQuery]);

  const handleChooseSmartTool = (tool: ToolDefinition) => {
    const filesToSend = tool.supportsMultiFile
      ? droppedFiles
      : [droppedFiles[0]];
    setPendingFiles(filesToSend);
    setDroppedFiles([]);
    navigate(tool.route);
  };

  const { siteSettings } = config;

  return (
    <div className="bg-dot-pattern relative min-h-[calc(100vh-4rem)]">
      {/* Subtle Coral Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 h-[380px] w-[780px] -translate-x-1/2 rounded-full bg-gradient-to-b from-rose-200/35 via-rose-100/15 to-transparent blur-3xl"
      />

      {/* Dynamic System Announcement Banner */}
      {siteSettings.bannerEnabled && siteSettings.bannerText.trim() && (
        <div className="relative z-10 mx-auto max-w-[1320px] px-4 pt-5 sm:px-6 lg:px-8">
          <div
            className={cn(
              'flex items-center justify-center gap-2.5 rounded-2xl border px-4 py-2.5 text-center text-xs font-semibold shadow-2xs sm:text-sm',
              siteSettings.bannerTone === 'promo' &&
                'border-rose-200 bg-rose-50/90 text-[#B91C1C]',
              siteSettings.bannerTone === 'info' &&
                'border-indigo-200 bg-indigo-50/90 text-indigo-800',
              siteSettings.bannerTone === 'warning' &&
                'border-amber-300 bg-amber-50/95 text-amber-900'
            )}
          >
            <Megaphone className="h-4 w-4 shrink-0" />
            <span>{siteSettings.bannerText}</span>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section className="relative z-10 mx-auto max-w-[1320px] px-4 pt-10 pb-8 sm:px-6 lg:px-8 lg:pt-14">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="mx-auto max-w-3xl text-center"
        >
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-rose-200/80 bg-white/90 px-3.5 py-1 text-xs font-semibold text-[#E5322D] shadow-xs">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Bộ công cụ PDF toàn diện • Xử lý 100% trên trình duyệt</span>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl sm:leading-[1.12]">
            Mọi công cụ xử lý{' '}
            <span className="bg-gradient-to-r from-[#E5322D] to-[#F43F5E] bg-clip-text text-transparent">
              PDF chuyên nghiệp
            </span>{' '}
            tại một nơi
          </h1>

          <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
            {siteSettings.slogan}
          </p>

          {/* Instant Tool Search + Smart Drop Strip */}
          <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-12">
            {/* Search Box */}
            <div className="relative sm:col-span-7">
              <Search className="pointer-events-none absolute top-1/2 left-4 h-4.5 w-4.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm công cụ PDF (ví dụ: gộp, cắt, nén, xoay...)"
                aria-label="Tìm kiếm công cụ PDF"
                className="h-13 w-full rounded-2xl border border-slate-200/90 bg-white/95 pr-10 pl-11 text-sm font-medium text-slate-900 shadow-sm outline-none transition-all placeholder:text-slate-400 focus:border-[#E5322D] focus:ring-4 focus:ring-rose-500/10"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa tìm kiếm"
                  className="absolute top-1/2 right-3 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Smart Drop CTA */}
            <div className="sm:col-span-5">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  handleIncomingFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <motion.button
                type="button"
                animate={{ scale: isDragging ? 1.03 : 1 }}
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.99 }}
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  'flex h-13 w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed px-4 text-sm font-bold transition-all',
                  isDragging
                    ? 'border-[#E5322D] bg-rose-50 text-[#E5322D] shadow-lg shadow-rose-500/15'
                    : 'border-rose-300 bg-white/95 text-[#E5322D] shadow-sm hover:border-[#E5322D] hover:bg-rose-50/60'
                )}
              >
                <FileUp className="h-4.5 w-4.5 shrink-0" />
                <span>
                  {isDragging
                    ? 'Thả file PDF để chọn công cụ...'
                    : 'Kéo thả hoặc chọn file PDF ngay'}
                </span>
              </motion.button>
            </div>
          </div>

          {dropError && (
            <div className="mx-auto mt-3 inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700">
              <AlertCircle className="h-4 w-4 text-[#E5322D]" />
              <span>{dropError}</span>
            </div>
          )}
        </motion.div>
      </section>

      {/* Category Pills + Bento Grid */}
      <section className="relative z-10 mx-auto max-w-[1320px] px-4 pb-16 sm:px-6 lg:px-8">
        {/* Sliding Category Filter Bar */}
        <div className="mb-8 flex flex-wrap items-center justify-center gap-1.5">
          <div className="inline-flex flex-wrap items-center justify-center gap-1 rounded-2xl border border-slate-200/80 bg-white/90 p-1.5 shadow-xs backdrop-blur-xs">
            {TOOL_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={cn(
                    'relative cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold transition-colors sm:text-sm',
                    active
                      ? 'text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="hub-category-pill"
                      transition={{
                        type: 'spring',
                        stiffness: 420,
                        damping: 32,
                      }}
                      className="absolute inset-0 rounded-xl bg-[#E5322D] shadow-sm shadow-rose-500/25"
                    />
                  )}
                  <span className="relative z-10">{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bento Grid of Tools */}
        {filteredTools.length === 0 ? (
          <div className="mx-auto max-w-md rounded-3xl border border-slate-200/80 bg-white p-10 text-center shadow-xs">
            <p className="text-base font-bold text-slate-800">
              Không tìm thấy công cụ phù hợp
            </p>
            <p className="mt-1.5 text-sm text-slate-500">
              Thử từ khóa khác hoặc chọn danh mục &ldquo;Tất cả&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
              }}
              className="mt-4 cursor-pointer rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              Xem tất cả công cụ
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredTools.map((tool, idx) => {
              const toolCfg = getToolConfig(tool.id);
              const dynBadge = getToolDisplayBadge(tool);
              const isEnabled = toolCfg.enabled;
              const isFeatured =
                isEnabled &&
                (tool.id === 'merge' || tool.id === 'split') &&
                selectedCategory === 'all' &&
                !searchQuery;

              return (
                <motion.button
                  key={tool.id}
                  type="button"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(idx * 0.03, 0.25) }}
                  whileHover={isEnabled ? { y: -4 } : undefined}
                  onClick={() => navigate(tool.route)}
                  className={cn(
                    'group relative flex cursor-pointer flex-col justify-between rounded-3xl border border-slate-200/85 bg-white p-6 text-left shadow-[0_6px_24px_-10px_rgba(15,23,42,0.06)] transition-all hover:shadow-[0_20px_40px_-15px_rgba(15,23,42,0.12)]',
                    tool.hoverBorder,
                    isFeatured && 'lg:col-span-2',
                    !isEnabled && 'bg-slate-50/90 opacity-75'
                  )}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div
                        className={cn(
                          'flex h-12 w-12 items-center justify-center rounded-2xl transition-transform duration-200 group-hover:scale-105',
                          tool.iconBg,
                          tool.iconText
                        )}
                      >
                        <ToolIcon name={tool.iconName} className="h-6 w-6" />
                      </div>

                      {!isEnabled ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200/80">
                          <Wrench className="h-3 w-3" />
                          <span>Đang bảo trì</span>
                        </span>
                      ) : (
                        dynBadge && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold',
                              dynBadge.type === 'popular' &&
                                'bg-rose-50 text-[#E5322D] ring-1 ring-rose-200/70',
                              dynBadge.type === 'new' &&
                                'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70',
                              dynBadge.type === 'ai-new' &&
                                'bg-gradient-to-r from-sky-50 to-fuchsia-50 text-fuchsia-700 ring-1 ring-fuchsia-200/70',
                              dynBadge.type === 'utility' &&
                                'bg-amber-50 text-amber-800 ring-1 ring-amber-200/70',
                              dynBadge.type === 'member-only' &&
                                'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/70'
                            )}
                          >
                            {dynBadge.type === 'member-only' && (
                              <Lock className="h-3 w-3" />
                            )}
                            <span>{dynBadge.label}</span>
                          </span>
                        )
                      )}
                    </div>

                    <h2 className="mt-4 text-lg font-extrabold text-slate-900 transition-colors group-hover:text-[#E5322D]">
                      {tool.name}
                    </h2>

                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                      {tool.description}
                    </p>

                    {tool.highlights && tool.highlights.length > 0 && (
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

                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs font-bold">
                    <span className="text-slate-400">{tool.categoryLabel}</span>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 transition-transform group-hover:translate-x-0.5',
                        isEnabled ? 'text-[#E5322D]' : 'text-amber-700'
                      )}
                    >
                      <span>
                        {isEnabled ? 'Mở công cụ' : 'Tạm khóa bảo trì'}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}

        {/* Bottom Trust Strip */}
        <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-2xs">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">
                Riêng tư 100% trên trình duyệt
              </p>
              <p className="text-xs text-slate-500">
                Tài liệu được xử lý cục bộ bằng WebAssembly/JS, không gửi đi
                đâu.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-2xs">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-[#E5322D]">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">
                Tốc độ tức thì, không chờ đợi
              </p>
              <p className="text-xs text-slate-500">
                Không tốn thời gian upload hay tải xuống qua hàng đợi server.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-2xs">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">
                Giao diện đồng bộ &amp; trực quan
              </p>
              <p className="text-xs text-slate-500">
                Xem trước từng trang sắc nét trước khi gộp, cắt, xoay hoặc nén.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Full-screen Drag Overlay Indicator */}
      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-rose-500/10 backdrop-blur-[2px]">
          <div className="rounded-3xl border-2 border-dashed border-[#E5322D] bg-white px-8 py-6 text-center shadow-2xl">
            <FileUp className="mx-auto h-10 w-10 text-[#E5322D]" />
            <p className="mt-2 text-lg font-extrabold text-slate-900">
              Thả file PDF vào đây
            </p>
            <p className="text-sm text-slate-500">
              {siteSettings.siteName} sẽ gợi ý công cụ phù hợp ngay lập tức
            </p>
          </div>
        </div>
      )}

      {/* Smart Drop Tool Picker Modal */}
      <SmartDropModal
        files={droppedFiles}
        onClose={() => setDroppedFiles([])}
        onSelectTool={handleChooseSmartTool}
      />
    </div>
  );
}
