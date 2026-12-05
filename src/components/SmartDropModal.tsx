import { AnimatePresence, motion } from 'framer-motion';
import { FileText, X, ArrowRight, Sparkles } from 'lucide-react';
import { LIVE_TOOLS, type ToolDefinition } from '../data/tools';
import { useSystemConfig } from '../context/SystemConfigContext';
import { formatBytes } from '../utils/pageParser';
import { cn } from '../utils/cn';
import { ToolIcon } from './ToolIcon';

interface SmartDropModalProps {
  files: File[];
  onClose: () => void;
  onSelectTool: (tool: ToolDefinition) => void;
}

export function SmartDropModal({
  files,
  onClose,
  onSelectTool,
}: SmartDropModalProps) {
  const { getToolConfig, getToolDisplayBadge } = useSystemConfig();
  const isOpen = files.length > 0;
  const totalSize = files.reduce((acc, f) => acc + f.size, 0);
  const isMulti = files.length > 1;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/45 backdrop-blur-xs"
          />

          {/* Modal Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="relative z-10 w-full max-w-2xl rounded-3xl border border-slate-200/90 bg-white p-6 shadow-2xl sm:p-8"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng hộp thoại"
              className="absolute top-5 right-5 flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-[#E5322D]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Nhận diện tệp PDF thông minh</span>
            </div>

            <h2 className="mt-3 text-xl font-extrabold text-slate-900 sm:text-2xl">
              Bạn muốn xử lý {files.length} tệp PDF này bằng công cụ nào?
            </h2>

            {/* File summary */}
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-[#E5322D]">
                <FileText className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900">
                  {files.length === 1
                    ? files[0].name
                    : `${files[0].name} và ${files.length - 1} tệp khác`}
                </p>
                <p className="text-xs text-slate-500">
                  Tổng dung lượng: <strong>{formatBytes(totalSize)}</strong>
                </p>
              </div>
            </div>

            {/* Suggested Tools Grid */}
            <div className="mt-6 grid max-h-[55vh] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
              {LIVE_TOOLS.filter((t) => t.acceptsPdf).map((tool) => {
                const cfg = getToolConfig(tool.id);
                const badge = getToolDisplayBadge(tool);
                const recommendedForMulti = isMulti && tool.supportsMultiFile;
                const singleNote = isMulti && !tool.supportsMultiFile;

                return (
                  <button
                    key={tool.id}
                    type="button"
                    disabled={!cfg.enabled}
                    onClick={() => onSelectTool(tool)}
                    className={cn(
                      'group flex cursor-pointer items-start gap-3.5 rounded-2xl border border-slate-200/90 bg-white p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:translate-y-0',
                      tool.hoverBorder,
                      recommendedForMulti && 'border-rose-200 bg-rose-50/25'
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
                        <span className="text-sm font-bold text-slate-900 group-hover:text-[#E5322D]">
                          {tool.name}
                        </span>
                        <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#E5322D]" />
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                        {tool.description}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {!cfg.enabled && (
                          <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            Đang bảo trì
                          </span>
                        )}
                        {cfg.enabled && badge?.type === 'member-only' && (
                          <span className="inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                            Chỉ dành cho Thành viên
                          </span>
                        )}
                        {cfg.enabled && recommendedForMulti && (
                          <span className="inline-block rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-[#E5322D]">
                            Phù hợp nhiều tệp
                          </span>
                        )}
                        {cfg.enabled && singleNote && (
                          <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                            Sử dụng tệp đầu tiên
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
