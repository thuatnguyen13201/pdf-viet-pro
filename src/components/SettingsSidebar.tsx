import { motion, AnimatePresence } from 'framer-motion';
import {
  Scissors,
  Plus,
  Trash2,
  AlertTriangle,
  ArrowRight,
  Layers,
  CheckSquare,
  SlidersHorizontal,
  Minus,
} from 'lucide-react';
import type {
  ExtractSubMode,
  PageRange,
  RangeSubMode,
  SplitMode,
} from '../types/pdf';
import type { ComputedOutputPlan } from '../utils/pageParser';
import { getRangeTheme } from '../utils/pageParser';
import { cn } from '../utils/cn';

interface SettingsSidebarProps {
  totalPages: number;
  splitMode: SplitMode;
  onSplitModeChange: (mode: SplitMode) => void;
  rangeSubMode: RangeSubMode;
  onRangeSubModeChange: (sub: RangeSubMode) => void;
  customRanges: PageRange[];
  onAddRange: () => void;
  onRemoveRange: (id: string) => void;
  onUpdateRange: (id: string, field: 'from' | 'to', value: string) => void;
  fixedStepInput: string;
  onFixedStepChange: (value: string) => void;
  mergeRanges: boolean;
  onMergeRangesChange: (checked: boolean) => void;
  extractSubMode: ExtractSubMode;
  onExtractSubModeChange: (sub: ExtractSubMode) => void;
  extractInput: string;
  onExtractInputChange: (value: string) => void;
  mergeExtracted: boolean;
  onMergeExtractedChange: (checked: boolean) => void;
  plan: ComputedOutputPlan;
  onExecuteSplit: () => void;
}

export function SettingsSidebar({
  totalPages,
  splitMode,
  onSplitModeChange,
  rangeSubMode,
  onRangeSubModeChange,
  customRanges,
  onAddRange,
  onRemoveRange,
  onUpdateRange,
  fixedStepInput,
  onFixedStepChange,
  mergeRanges,
  onMergeRangesChange,
  extractSubMode,
  onExtractSubModeChange,
  extractInput,
  onExtractInputChange,
  mergeExtracted,
  onMergeExtractedChange,
  plan,
  onExecuteSplit,
}: SettingsSidebarProps) {
  const outputCount = plan.outputGroups.length;
  const fixedStepNum = Number(fixedStepInput) || 0;

  return (
    <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
      {/* Top Mode Tabs */}
      <div className="border-b border-slate-200/80 p-4">
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => onSplitModeChange('range')}
            className={cn(
              'relative flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition-colors sm:text-sm',
              splitMode === 'range'
                ? 'text-slate-900'
                : 'text-slate-500 hover:text-slate-800'
            )}
          >
            {splitMode === 'range' && (
              <motion.span
                layoutId="split-mode-tab"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-xl bg-white shadow-xs ring-1 ring-slate-200/80"
              />
            )}
            <SlidersHorizontal className="relative z-10 h-4 w-4 text-[#E5322D]" />
            <span className="relative z-10">Tách theo khoảng</span>
          </button>

          <button
            type="button"
            onClick={() => onSplitModeChange('extract')}
            className={cn(
              'relative flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition-colors sm:text-sm',
              splitMode === 'extract'
                ? 'text-slate-900'
                : 'text-slate-500 hover:text-slate-800'
            )}
          >
            {splitMode === 'extract' && (
              <motion.span
                layoutId="split-mode-tab"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-xl bg-white shadow-xs ring-1 ring-slate-200/80"
              />
            )}
            <CheckSquare className="relative z-10 h-4 w-4 text-[#E5322D]" />
            <span className="relative z-10">Trích xuất trang</span>
          </button>
        </div>
      </div>

      {/* Scrollable Configuration Body */}
      <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
        {splitMode === 'range' ? (
          <>
            {/* Range Sub-mode Switch */}
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                Chế độ chia khoảng
              </p>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 p-1">
                <button
                  type="button"
                  onClick={() => onRangeSubModeChange('custom')}
                  className={cn(
                    'relative cursor-pointer rounded-lg py-2 text-xs font-semibold transition-colors',
                    rangeSubMode === 'custom'
                      ? 'text-[#E5322D]'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  {rangeSubMode === 'custom' && (
                    <motion.span
                      layoutId="range-submode"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-white shadow-xs ring-1 ring-rose-200"
                    />
                  )}
                  <span className="relative z-10">Khoảng tùy chỉnh</span>
                </button>

                <button
                  type="button"
                  onClick={() => onRangeSubModeChange('fixed')}
                  className={cn(
                    'relative cursor-pointer rounded-lg py-2 text-xs font-semibold transition-colors',
                    rangeSubMode === 'fixed'
                      ? 'text-[#E5322D]'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  {rangeSubMode === 'fixed' && (
                    <motion.span
                      layoutId="range-submode"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-white shadow-xs ring-1 ring-rose-200"
                    />
                  )}
                  <span className="relative z-10">Khoảng cố định</span>
                </button>
              </div>
            </div>

            {rangeSubMode === 'custom' ? (
              <div className="space-y-3">
                <AnimatePresence initial={false}>
                  {customRanges.map((range, idx) => {
                    const theme = getRangeTheme(idx);
                    const rangeError = plan.perRangeErrors[range.id];

                    return (
                      <motion.div
                        key={range.id}
                        layout
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        className={cn(
                          'rounded-2xl border p-3.5 transition-colors',
                          rangeError
                            ? 'border-rose-300 bg-rose-50/60'
                            : 'border-slate-200/90 bg-slate-50/70'
                        )}
                      >
                        <div className="mb-2.5 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn('h-2.5 w-2.5 rounded-full', theme.dot)}
                            />
                            <span className="text-xs font-bold text-slate-800">
                              Khoảng {idx + 1}
                            </span>
                          </div>

                          {customRanges.length > 1 && (
                            <button
                              type="button"
                              onClick={() => onRemoveRange(range.id)}
                              title={`Xóa khoảng ${idx + 1}`}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 transition-colors hover:bg-rose-100 hover:text-[#E5322D]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Xóa</span>
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                              Từ trang
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={totalPages}
                              inputMode="numeric"
                              value={range.from}
                              onChange={(e) =>
                                onUpdateRange(range.id, 'from', e.target.value)
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none transition-all focus:border-[#E5322D] focus:ring-2 focus:ring-rose-500/15"
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                              Đến trang
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={totalPages}
                              inputMode="numeric"
                              value={range.to}
                              onChange={(e) =>
                                onUpdateRange(range.id, 'to', e.target.value)
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none transition-all focus:border-[#E5322D] focus:ring-2 focus:ring-rose-500/15"
                            />
                          </div>
                        </div>

                        {rangeError && (
                          <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-[#E5322D]">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{rangeError}</span>
                          </p>
                        )}
                      </motion.div>
                    );
                  })}
                </AnimatePresence>

                <button
                  type="button"
                  onClick={onAddRange}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-dashed border-rose-300 bg-rose-50/40 py-2.5 text-xs font-bold text-[#E5322D] transition-all hover:border-[#E5322D] hover:bg-rose-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>+ Thêm khoảng mới</span>
                </button>
              </div>
            ) : (
              /* Fixed Interval Sub-mode */
              <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
                <label className="block text-xs font-bold text-slate-800">
                  Cắt thành các tệp, mỗi tệp có số trang là:
                </label>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onFixedStepChange(String(Math.max(1, fixedStepNum - 1)))
                    }
                    className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100"
                    aria-label="Giảm số trang mỗi tệp"
                  >
                    <Minus className="h-4 w-4" />
                  </button>

                  <input
                    type="number"
                    min={1}
                    max={totalPages}
                    inputMode="numeric"
                    value={fixedStepInput}
                    onChange={(e) => onFixedStepChange(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-center text-base font-bold text-slate-900 outline-none focus:border-[#E5322D] focus:ring-2 focus:ring-rose-500/15"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      onFixedStepChange(
                        String(Math.min(totalPages, fixedStepNum + 1))
                      )
                    }
                    className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100"
                    aria-label="Tăng số trang mỗi tệp"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                {plan.isValid && (
                  <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-800">
                    Tài liệu <strong>{totalPages} trang</strong> sẽ được tách
                    thành{' '}
                    <strong>{plan.visualGroups.length} tệp PDF</strong>{' '}
                    (mỗi tệp tối đa {fixedStepInput} trang).
                  </div>
                )}
              </div>
            )}

            {/* Merge Ranges Checkbox */}
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 transition-colors hover:border-slate-300">
              <input
                type="checkbox"
                checked={mergeRanges}
                onChange={(e) => onMergeRangesChange(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#E5322D]"
              />
              <span className="text-xs leading-relaxed font-medium text-slate-700">
                Gộp tất cả các khoảng đã chọn thành một tệp PDF duy nhất
              </span>
            </label>
          </>
        ) : (
          /* Extract Pages Mode */
          <>
            <div className="space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Phương thức trích xuất
              </p>

              <button
                type="button"
                onClick={() => onExtractSubModeChange('all')}
                className={cn(
                  'flex w-full cursor-pointer items-start gap-3 rounded-2xl border p-3.5 text-left transition-all',
                  extractSubMode === 'all'
                    ? 'border-[#E5322D] bg-rose-50/45 ring-2 ring-rose-500/15'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                )}
              >
                <div
                  className={cn(
                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl',
                    extractSubMode === 'all'
                      ? 'bg-[#E5322D] text-white'
                      : 'bg-slate-100 text-slate-600'
                  )}
                >
                  <Layers className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Trích xuất tất cả các trang
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Mỗi trang trong tài liệu sẽ thành 1 tệp PDF độc lập (
                    {totalPages} tệp).
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onExtractSubModeChange('select')}
                className={cn(
                  'flex w-full cursor-pointer items-start gap-3 rounded-2xl border p-3.5 text-left transition-all',
                  extractSubMode === 'select'
                    ? 'border-[#E5322D] bg-rose-50/45 ring-2 ring-rose-500/15'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                )}
              >
                <div
                  className={cn(
                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl',
                    extractSubMode === 'select'
                      ? 'bg-[#E5322D] text-white'
                      : 'bg-slate-100 text-slate-600'
                  )}
                >
                  <CheckSquare className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Chọn trang cần trích xuất
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Nhập số trang hoặc nhấp trực tiếp trên lưới xem trước bên
                    trái.
                  </p>
                </div>
              </button>
            </div>

            {extractSubMode === 'select' && (
              <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
                <label
                  htmlFor="extract-pages-input"
                  className="block text-xs font-bold text-slate-800"
                >
                  Các trang muốn trích xuất:
                </label>
                <input
                  id="extract-pages-input"
                  type="text"
                  placeholder="Ví dụ: 1, 3-5, 6"
                  value={extractInput}
                  onChange={(e) => onExtractInputChange(e.target.value)}
                  className={cn(
                    'mt-2 w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none transition-all',
                    !plan.isValid
                      ? 'border-rose-300 focus:border-[#E5322D] focus:ring-2 focus:ring-rose-500/20'
                      : 'border-slate-200 focus:border-[#E5322D] focus:ring-2 focus:ring-rose-500/15'
                  )}
                />
                <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                  Hỗ trợ dấu phẩy và dấu gạch ngang. Ví dụ:{' '}
                  <code className="rounded bg-white px-1 py-0.5 font-semibold text-slate-700 ring-1 ring-slate-200">
                    1, 3-5, 6
                  </code>
                </p>
              </div>
            )}

            {/* Merge Extracted Checkbox */}
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 transition-colors hover:border-slate-300">
              <input
                type="checkbox"
                checked={mergeExtracted}
                onChange={(e) => onMergeExtractedChange(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#E5322D]"
              />
              <span className="text-xs leading-relaxed font-medium text-slate-700">
                Gộp các trang đã trích xuất thành một tệp PDF duy nhất
              </span>
            </label>
          </>
        )}
      </div>

      {/* Sticky Bottom CTA */}
      <div className="border-t border-slate-200/80 bg-white/95 p-4 backdrop-blur-md">
        <AnimatePresence>
          {!plan.isValid && plan.errorMessage && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5322D]" />
              <span>{plan.errorMessage}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          type="button"
          disabled={!plan.isValid}
          whileHover={plan.isValid ? { y: -1, scale: 1.01 } : undefined}
          whileTap={plan.isValid ? { scale: 0.99 } : undefined}
          onClick={onExecuteSplit}
          className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-white shadow-[0_12px_28px_-8px_rgba(229,50,45,0.55)] transition-colors hover:bg-[#d32823] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
        >
          <span className="flex items-center gap-2 text-base font-bold">
            <Scissors className="h-4.5 w-4.5" />
            <span>Cắt PDF</span>
            <ArrowRight className="h-4 w-4" />
          </span>

          <span className="rounded-xl bg-white/20 px-2.5 py-1 text-xs font-bold backdrop-blur-xs">
            {plan.isValid ? `Tạo ${outputCount} tệp PDF` : 'Chưa hợp lệ'}
          </span>
        </motion.button>
      </div>
    </aside>
  );
}
