import { Fragment, useMemo } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCw,
  Upload,
  Scissors,
  CheckSquare,
  Square,
  FileText,
} from 'lucide-react';
import type {
  ExtractSubMode,
  PdfDocumentMeta,
  ResolvedGroup,
  SplitMode,
} from '../types/pdf';
import type { ThumbnailRenderQueue } from '../utils/pdfRenderer';
import {
  formatBytes,
  formatPageListSummary,
  getRangeTheme,
} from '../utils/pageParser';
import { cn } from '../utils/cn';
import { PageThumbnail } from './PageThumbnail';

interface PageGridProps {
  meta: PdfDocumentMeta;
  renderQueue: ThumbnailRenderQueue;
  splitMode: SplitMode;
  extractSubMode: ExtractSubMode;
  visualGroups: ResolvedGroup[];
  mergeRanges: boolean;
  selectedPagesSet: Set<number>;
  rotation: number;
  zoomLevel: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onRotateAll: () => void;
  onChangeFile: () => void;
  onToggleExtractPage: (pageNumber: number) => void;
  onQuickSelect: (preset: 'all' | 'none' | 'odd' | 'even') => void;
}

const ZOOM_GRID_CLASSES: Record<number, string> = {
  1: 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6',
  2: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
  4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3',
};

export function PageGrid({
  meta,
  renderQueue,
  splitMode,
  extractSubMode,
  visualGroups,
  mergeRanges,
  selectedPagesSet,
  rotation,
  zoomLevel,
  onZoomIn,
  onZoomOut,
  onRotateAll,
  onChangeFile,
  onToggleExtractPage,
  onQuickSelect,
}: PageGridProps) {
  const gridColsClass = ZOOM_GRID_CLASSES[zoomLevel] ?? ZOOM_GRID_CLASSES[2];

  const allPages = useMemo(
    () => Array.from({ length: meta.totalPages }, (_, i) => i + 1),
    [meta.totalPages]
  );

  const unselectedPagesInRangeMode = useMemo(() => {
    if (splitMode !== 'range' || visualGroups.length === 0) return [];
    const included = new Set<number>();
    visualGroups.forEach((g) => g.pages.forEach((p) => included.add(p)));
    return allPages.filter((p) => !included.has(p));
  }, [allPages, splitMode, visualGroups]);

  return (
    <div className="flex flex-1 flex-col bg-slate-50/70">
      {/* Top Workspace Toolbar */}
      <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-[#E5322D] ring-1 ring-rose-100">
            <FileText className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <p
              className="truncate text-sm font-bold text-slate-900"
              title={meta.fileName}
            >
              {meta.fileName}
            </p>
            <p className="text-xs text-slate-500">
              <span className="font-semibold text-slate-700">
                {meta.totalPages} trang
              </span>{' '}
              • {formatBytes(meta.fileSize)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Zoom Controls */}
          <div className="inline-flex items-center rounded-xl border border-slate-200/90 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={onZoomOut}
              disabled={zoomLevel <= 1}
              title="Thu nhỏ lưới xem trước"
              aria-label="Zoom -"
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ZoomOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Zoom -</span>
            </button>
            <div className="h-4 w-px bg-slate-200" />
            <button
              type="button"
              onClick={onZoomIn}
              disabled={zoomLevel >= 4}
              title="Phóng to lưới xem trước"
              aria-label="Zoom +"
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ZoomIn className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Zoom +</span>
            </button>
          </div>

          {/* Rotate All */}
          <button
            type="button"
            onClick={onRotateAll}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-all hover:border-slate-300 hover:bg-slate-50"
          >
            <RotateCw className="h-3.5 w-3.5 text-slate-600" />
            <span>Xoay tất cả</span>
            {rotation !== 0 && (
              <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-[#E5322D]">
                {rotation}°
              </span>
            )}
          </button>

          {/* Change PDF File */}
          <button
            type="button"
            onClick={onChangeFile}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-all hover:border-rose-200 hover:bg-rose-50 hover:text-[#E5322D]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Đổi file PDF khác</span>
          </button>
        </div>
      </div>

      {/* Extract Quick Action Bar */}
      {splitMode === 'extract' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 bg-slate-100/70 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">
              {extractSubMode === 'all'
                ? `Đang chọn tất cả ${meta.totalPages} trang`
                : `Đã chọn ${selectedPagesSet.size} / ${meta.totalPages} trang`}
            </span>
            <span className="hidden text-slate-400 sm:inline">•</span>
            <span className="hidden text-slate-500 sm:inline">
              Nhấp vào từng trang bên dưới để chọn hoặc bỏ chọn nhanh
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onQuickSelect('all')}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:border-emerald-300 hover:text-emerald-700"
            >
              <CheckSquare className="h-3.5 w-3.5" />
              <span>Chọn tất cả</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickSelect('none')}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:border-rose-300 hover:text-[#E5322D]"
            >
              <Square className="h-3.5 w-3.5" />
              <span>Bỏ chọn</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickSelect('odd')}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
            >
              Trang lẻ
            </button>
            <button
              type="button"
              onClick={() => onQuickSelect('even')}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
            >
              Trang chẵn
            </button>
          </div>
        </div>
      )}

      {/* Main Grid Area */}
      <div className="flex-1 p-4 sm:p-6">
        {splitMode === 'range' && visualGroups.length > 0 ? (
          <div className="space-y-4">
            {visualGroups.map((group, idx) => {
              const theme = getRangeTheme(group.colorIndex);
              return (
                <Fragment key={group.id}>
                  {/* Scissors Split Indicator Between Ranges */}
                  {idx > 0 && (
                    <div className="relative flex items-center py-2">
                      <div className="w-full border-t-2 border-dashed border-slate-300" />
                      <div className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-bold text-slate-600 shadow-xs">
                        <Scissors className="h-3.5 w-3.5 text-[#E5322D]" />
                        <span>Điểm cắt</span>
                      </div>
                    </div>
                  )}

                  {/* Color-coded Range Group Box */}
                  <div
                    className={cn(
                      'rounded-3xl border-2 p-4 sm:p-5 transition-colors',
                      theme.border,
                      theme.bg
                    )}
                  >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold shadow-2xs',
                            theme.badgeBg,
                            theme.badgeText
                          )}
                        >
                          <span
                            className={cn('h-2 w-2 rounded-full', theme.dot)}
                          />
                          <span>{group.label}</span>
                        </span>
                        {mergeRanges && (
                          <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                            Sẽ gộp chung 1 tệp
                          </span>
                        )}
                      </div>

                      <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200/80">
                        {formatPageListSummary(group.pages)} •{' '}
                        {group.pages.length} trang
                      </span>
                    </div>

                    <div className={cn('grid gap-4', gridColsClass)}>
                      {group.pages.map((pageNumber, pIdx) => (
                        <PageThumbnail
                          key={`${group.id}-${pageNumber}-${pIdx}`}
                          pageNumber={pageNumber}
                          renderQueue={renderQueue}
                          rotation={rotation}
                        />
                      ))}
                    </div>
                  </div>
                </Fragment>
              );
            })}

            {/* Unselected Pages Notice */}
            {unselectedPagesInRangeMode.length > 0 && (
              <div className="mt-6 rounded-3xl border border-dashed border-slate-300 bg-slate-100/60 p-4 sm:p-5">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Các trang không thuộc khoảng đã chọn (
                    {unselectedPagesInRangeMode.length} trang)
                  </span>
                </div>
                <div className={cn('grid gap-4', gridColsClass)}>
                  {unselectedPagesInRangeMode.map((pageNumber) => (
                    <PageThumbnail
                      key={`unselected-${pageNumber}`}
                      pageNumber={pageNumber}
                      renderQueue={renderQueue}
                      rotation={rotation}
                      dimmed
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Fallback Grid (Extract mode OR when range inputs are temporarily empty/invalid) */
          <div className={cn('grid gap-4', gridColsClass)}>
            {allPages.map((pageNumber) => {
              const isSelected =
                splitMode === 'extract' &&
                (extractSubMode === 'all' || selectedPagesSet.has(pageNumber));
              return (
                <PageThumbnail
                  key={`page-${pageNumber}`}
                  pageNumber={pageNumber}
                  renderQueue={renderQueue}
                  rotation={rotation}
                  selectable={splitMode === 'extract'}
                  selected={isSelected}
                  onToggleSelect={onToggleExtractPage}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
