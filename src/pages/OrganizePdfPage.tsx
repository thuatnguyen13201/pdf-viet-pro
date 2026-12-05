import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { PDFDocument } from 'pdf-lib';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CopyPlus,
  Download,
  FilePlus2,
  FileText,
  GripVertical,
  LayoutGrid,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
  AlertTriangle,
} from 'lucide-react';
import type { AppStage } from '../types/pdf';
import { formatBytes, getRangeTheme } from '../utils/pageParser';
import { loadPdfProxy, ThumbnailRenderQueue } from '../utils/pdfRenderer';
import { triggerBytesDownload } from '../utils/pdfMerger';
import {
  exportOrganizedPdf,
  type OrganizedPageItem,
  type OrganizedPdfResult,
  type SourcePdfRecord,
} from '../utils/pdfOrganizer';
import { generateSamplePdfBytes } from '../utils/samplePdf';
import { usePendingFiles } from '../context/PendingFileContext';
import { useUploadValidator } from '../hooks/useUploadValidator';
import { cn } from '../utils/cn';
import { HeroUpload } from '../components/HeroUpload';
import { PageThumbnail } from '../components/PageThumbnail';
import { ProcessingView } from '../components/ProcessingView';

const ZOOM_GRID_CLASSES: Record<number, string> = {
  1: 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6',
  2: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
  4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3',
};

interface SortableOrganizeTileProps {
  item: OrganizedPageItem;
  index: number;
  renderQueue: ThumbnailRenderQueue;
  showSourceTag: boolean;
  onRotate: (uid: string) => void;
  onDuplicate: (uid: string) => void;
  onDelete: (uid: string) => void;
}

function SortableOrganizeTile({
  item,
  index,
  renderQueue,
  showSourceTag,
  onRotate,
  onDuplicate,
  onDelete,
}: SortableOrganizeTileProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.uid });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const theme = getRangeTheme(item.sourceColorIndex);

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={cn(
        'group relative flex cursor-grab flex-col rounded-2xl border bg-white p-2.5 shadow-xs transition-shadow hover:border-indigo-300 hover:shadow-md active:cursor-grabbing',
        isDragging
          ? 'z-30 opacity-40 ring-2 ring-indigo-500'
          : 'border-slate-200/90'
      )}
    >
      {/* Top Row: New Order + Source Tag + Action Buttons */}
      <div className="mb-2 flex items-center justify-between gap-1">
        <div className="flex min-w-0 items-center gap-1">
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-extrabold text-slate-800">
            <GripVertical className="h-3 w-3 text-slate-400" />
            <span>#{index + 1}</span>
          </span>
          {showSourceTag && (
            <span
              className={cn(
                'h-2.5 w-2.5 shrink-0 rounded-full',
                theme.dot
              )}
              title={item.sourceFileName}
            />
          )}
          {item.rotation !== 0 && (
            <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
              {item.rotation}°
            </span>
          )}
        </div>

        <div
          className="flex items-center gap-0.5"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRotate(item.uid);
            }}
            title="Xoay 90°"
            aria-label={`Xoay trang ${index + 1}`}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-indigo-50 hover:text-indigo-600"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDuplicate(item.uid);
            }}
            title="Nhân bản trang"
            aria-label={`Nhân bản trang ${index + 1}`}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-emerald-50 hover:text-emerald-600"
          >
            <CopyPlus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(item.uid);
            }}
            title="Xóa trang"
            aria-label={`Xóa trang ${index + 1}`}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-rose-50 hover:text-[#E5322D]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Reused Lazy PageThumbnail (no nested borders by wrapping cleanly) */}
      <div className="pointer-events-none">
        <PageThumbnail
          pageNumber={item.originalPageNumber}
          renderQueue={renderQueue}
          rotation={item.rotation}
        />
      </div>
    </div>
  );
}

export function OrganizePdfPage() {
  const { consumePendingFiles } = usePendingFiles();
  const {
    validateFiles,
    validatePageCount,
    validateBeforeProcess,
    recordSuccess,
  } = useUploadValidator('organize');
  const addInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const [stage, setStage] = useState<AppStage>('upload');
  const sourcesRef = useRef<Map<string, SourcePdfRecord>>(new Map());
  const [sourceCount, setSourceCount] = useState(0);
  const [pages, setPages] = useState<OrganizedPageItem[]>([]);
  const [initialPagesSnapshot, setInitialPagesSnapshot] = useState<
    OrganizedPageItem[]
  >([]);
  const [activeUid, setActiveUid] = useState<string | null>(null);

  const [zoomLevel, setZoomLevel] = useState(2);
  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [result, setResult] = useState<OrganizedPdfResult | null>(null);

  const cleanupAllSources = useCallback(() => {
    for (const src of sourcesRef.current.values()) {
      src.renderQueue.destroy();
      src.proxy.destroy().catch(() => {});
    }
    sourcesRef.current.clear();
    setSourceCount(0);
  }, []);

  useEffect(() => {
    return () => {
      cleanupAllSources();
    };
  }, [cleanupAllSources]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const addDocuments = useCallback(
    async (
      docs: Array<{ name: string; size: number; bytes: Uint8Array }>,
      replaceExisting: boolean
    ) => {
      setErrorMessage(null);
      setIsLoading(true);
      try {
        if (replaceExisting) {
          cleanupAllSources();
        }

        const newPages: OrganizedPageItem[] = [];
        let colorCursor = replaceExisting ? 0 : sourcesRef.current.size;

        for (const doc of docs) {
          const pdfDoc = await PDFDocument.load(doc.bytes);
          const totalPages = pdfDoc.getPageCount();
          if (totalPages < 1) {
            throw new Error(`Tệp "${doc.name}" không có trang nào.`);
          }
          if (!validatePageCount(totalPages)) {
            return;
          }
          const proxy = await loadPdfProxy(doc.bytes);
          const renderQueue = new ThumbnailRenderQueue(proxy);
          const sourceId = `src-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

          const record: SourcePdfRecord = {
            sourceId,
            fileName: doc.name,
            fileSize: doc.size,
            totalPages,
            bytes: doc.bytes,
            colorIndex: colorCursor++,
            proxy,
            renderQueue,
          };

          sourcesRef.current.set(sourceId, record);

          for (let p = 1; p <= totalPages; p++) {
            newPages.push({
              uid: `${sourceId}-p${p}-${Math.random().toString(36).slice(2, 6)}`,
              sourceId,
              sourceFileName: doc.name,
              sourceColorIndex: record.colorIndex,
              originalPageNumber: p,
              rotation: 0,
            });
          }
        }

        setSourceCount(sourcesRef.current.size);
        setPages((prev) => {
          const updated = replaceExisting ? newPages : [...prev, ...newPages];
          if (replaceExisting || prev.length === 0) {
            setInitialPagesSnapshot(updated.map((p) => ({ ...p })));
          } else {
            setInitialPagesSnapshot((snap) => [
              ...snap,
              ...newPages.map((p) => ({ ...p })),
            ]);
          }
          return updated;
        });
        setResult(null);
        setStage('workspace');
      } catch (err) {
        console.error('Organize load error:', err);
        setErrorMessage(
          'Không thể đọc tệp PDF này. Vui lòng kiểm tra tệp có hợp lệ hoặc có mật khẩu bảo vệ hay không.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [cleanupAllSources, validatePageCount]
  );

  const handleFilesSelected = useCallback(
    async (files: File[], replaceExisting: boolean) => {
      const validPdfs = files.filter(
        (f) =>
          f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
      );
      if (validPdfs.length === 0) {
        setErrorMessage('Vui lòng chọn tệp có định dạng .PDF hợp lệ.');
        return;
      }
      if (
        !validateFiles(validPdfs, {
          existingCount: replaceExisting ? 0 : sourceCount,
          isBatchTool: true,
        })
      ) {
        return;
      }
      const docs = await Promise.all(
        validPdfs.map(async (f) => ({
          name: f.name,
          size: f.size,
          bytes: new Uint8Array(await f.arrayBuffer()),
        }))
      );
      await addDocuments(docs, replaceExisting);
    },
    [addDocuments, sourceCount, validateFiles]
  );

  useEffect(() => {
    const pending = consumePendingFiles();
    if (pending.length > 0) {
      handleFilesSelected(pending, true);
    }
  }, [consumePendingFiles, handleFilesSelected]);

  const handleLoadSample = useCallback(async () => {
    setErrorMessage(null);
    setIsGeneratingSample(true);
    try {
      const bytes = await generateSamplePdfBytes();
      await addDocuments(
        [
          {
            name: 'PDF_VIET_PRO_Mau_6_Trang.pdf',
            size: bytes.byteLength,
            bytes,
          },
        ],
        true
      );
    } catch (err) {
      console.error('Sample organize error:', err);
      setErrorMessage('Không thể tạo file PDF mẫu. Vui lòng thử lại.');
    } finally {
      setIsGeneratingSample(false);
    }
  }, [addDocuments]);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveUid(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveUid(null);
    if (over && active.id !== over.id) {
      setPages((prev) => {
        const oldIdx = prev.findIndex((p) => p.uid === active.id);
        const newIdx = prev.findIndex((p) => p.uid === over.id);
        return arrayMove(prev, oldIdx, newIdx);
      });
    }
  };

  const handleRotatePage = (uid: string) => {
    setPages((prev) =>
      prev.map((p) =>
        p.uid === uid ? { ...p, rotation: (p.rotation + 90) % 360 } : p
      )
    );
  };

  const handleRotateAll = () => {
    setPages((prev) =>
      prev.map((p) => ({ ...p, rotation: (p.rotation + 90) % 360 }))
    );
  };

  const handleDuplicatePage = (uid: string) => {
    setPages((prev) => {
      const idx = prev.findIndex((p) => p.uid === uid);
      if (idx === -1) return prev;
      const target = prev[idx];
      const clone: OrganizedPageItem = {
        ...target,
        uid: `${target.sourceId}-dup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };
      const copy = [...prev];
      copy.splice(idx + 1, 0, clone);
      return copy;
    });
  };

  const handleDeletePage = (uid: string) => {
    setPages((prev) => prev.filter((p) => p.uid !== uid));
  };

  const handleRestoreInitial = () => {
    setPages(initialPagesSnapshot.map((p) => ({ ...p })));
  };

  const handleExport = async () => {
    if (pages.length === 0) return;
    if (!validateBeforeProcess()) return;
    setStage('processing');
    setProgress(5);
    setStatusText('Đang chuẩn bị xuất tài liệu...');
    try {
      const res = await exportOrganizedPdf(
        sourcesRef.current,
        pages,
        (pct, text) => {
          setProgress(pct);
          setStatusText(text);
        }
      );
      setResult(res);
      recordSuccess(res.name, res.size);
      setStage('done');
    } catch (err) {
      console.error('Export organize error:', err);
      setErrorMessage('Đã xảy ra lỗi khi xuất tệp PDF. Vui lòng thử lại.');
      setStage('workspace');
    }
  };

  const handleResetToUpload = () => {
    cleanupAllSources();
    setPages([]);
    setInitialPagesSnapshot([]);
    setResult(null);
    setErrorMessage(null);
    setStage('upload');
  };

  const rotatedCount = pages.filter((p) => p.rotation !== 0).length;
  const gridColsClass = ZOOM_GRID_CLASSES[zoomLevel] ?? ZOOM_GRID_CLASSES[2];
  const activePage = pages.find((p) => p.uid === activeUid) ?? null;

  return (
    <>
      <input
        ref={addInputRef}
        type="file"
        multiple
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            handleFilesSelected(Array.from(e.target.files), false);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        multiple
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            handleFilesSelected(Array.from(e.target.files), true);
          }
          e.target.value = '';
        }}
      />

      <AnimatePresence mode="wait">
        {stage === 'upload' && (
          <motion.div
            key="org-upload"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <HeroUpload
              multiple
              onFilesSelected={(files) => handleFilesSelected(files, true)}
              onLoadSample={handleLoadSample}
              isLoading={isLoading}
              isGeneratingSample={isGeneratingSample}
              errorMessage={errorMessage}
              eyebrow="Tổ chức trang thông minh • Xoay, xóa & nhân bản"
              titlePrefix="Tổ chức & Sắp xếp"
              titleAccent="trang PDF"
              subtitle="Kéo thả thay đổi thứ tự từng trang, xoay ngang/dọc 90°, nhân bản hoặc loại bỏ các trang thừa trực quan trên một lưới duy nhất."
              ctaLabel="Chọn tệp PDF"
              sampleLabel="Dùng thử với file PDF mẫu (6 trang)"
            />
          </motion.div>
        )}

        {stage === 'workspace' && (
          <motion.div
            key="org-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            {/* Left 70%: Unified Sortable Page Grid */}
            <div className="flex w-full flex-col bg-slate-50/70 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Bố cục trang hiện tại ({pages.length} trang)
                  </p>
                  <p className="text-xs text-slate-500">
                    Từ {sourceCount} tệp PDF • Kéo thả từng trang để sắp xếp lại
                    thứ tự
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Zoom */}
                  <div className="inline-flex items-center rounded-xl border border-slate-200/90 bg-slate-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setZoomLevel((z) => Math.max(1, z - 1))}
                      disabled={zoomLevel <= 1}
                      aria-label="Zoom -"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-40"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Zoom -</span>
                    </button>
                    <div className="h-4 w-px bg-slate-200" />
                    <button
                      type="button"
                      onClick={() => setZoomLevel((z) => Math.min(4, z + 1))}
                      disabled={zoomLevel >= 4}
                      aria-label="Zoom +"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-40"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Zoom +</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleRotateAll}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>Xoay tất cả</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => addInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-[#E5322D] hover:bg-rose-100"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    <span>+ Thêm file PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRestoreInitial}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Khôi phục</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => replaceInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-rose-200 hover:text-[#E5322D]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Đổi file khác</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 p-4 sm:p-6">
                {pages.length === 0 ? (
                  <div className="mx-auto my-12 max-w-md rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
                    <p className="text-base font-bold text-slate-800">
                      Không còn trang nào trong tài liệu
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      Nhấn &ldquo;Khôi phục&rdquo; để lấy lại toàn bộ các trang
                      ban đầu hoặc thêm tệp PDF mới.
                    </p>
                    <button
                      type="button"
                      onClick={handleRestoreInitial}
                      className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#E5322D] px-4 py-2 text-xs font-bold text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Khôi phục ban đầu</span>
                    </button>
                  </div>
                ) : (
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragStart={handleDragStart}
                    onDragEnd={handleDragEnd}
                  >
                    <SortableContext
                      items={pages.map((p) => p.uid)}
                      strategy={rectSortingStrategy}
                    >
                      <div className={cn('grid gap-4', gridColsClass)}>
                        {pages.map((item, idx) => {
                          const src = sourcesRef.current.get(item.sourceId);
                          if (!src) return null;
                          return (
                            <SortableOrganizeTile
                              key={item.uid}
                              item={item}
                              index={idx}
                              renderQueue={src.renderQueue}
                              showSourceTag={sourceCount > 1}
                              onRotate={handleRotatePage}
                              onDuplicate={handleDuplicatePage}
                              onDelete={handleDeletePage}
                            />
                          );
                        })}
                      </div>
                    </SortableContext>

                    <DragOverlay>
                      {activePage && (
                        <div className="w-44 rounded-2xl border-2 border-indigo-500 bg-white p-2.5 shadow-2xl">
                          <div className="flex aspect-[210/297] items-center justify-center rounded-xl bg-indigo-50 text-xs font-bold text-indigo-700">
                            Trang gốc {activePage.originalPageNumber}
                          </div>
                        </div>
                      )}
                    </DragOverlay>
                  </DndContext>
                )}
              </div>
            </div>

            {/* Right 30%: Summary & Export Sidebar */}
            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <LayoutGrid className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Tổ chức &amp; Chỉnh trang
                    </h2>
                    <p className="text-xs text-slate-500">
                      Sắp xếp, xoay 90°, nhân bản hoặc xóa trang
                    </p>
                  </div>
                </div>
              </div>

              <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto p-5">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Trang xuất
                    </p>
                    <p className="mt-1 text-lg font-extrabold text-slate-900">
                      {pages.length}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Đã xoay
                    </p>
                    <p className="mt-1 text-lg font-extrabold text-indigo-600">
                      {rotatedCount}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Tệp nguồn
                    </p>
                    <p className="mt-1 text-lg font-extrabold text-slate-900">
                      {sourceCount}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 text-xs leading-relaxed text-slate-600">
                  <p className="font-bold text-slate-800">Hướng dẫn nhanh:</p>
                  <ul className="mt-2 space-y-1.5">
                    <li>• Giữ và kéo bất kỳ thẻ trang nào để đổi thứ tự.</li>
                    <li>
                      • Bấm biểu tượng <strong>Xoay</strong> để xoay trang 90°.
                    </li>
                    <li>
                      • Bấm <strong>Nhân bản</strong> để tạo thêm bản sao trang.
                    </li>
                    <li>
                      • Bấm <strong>Thùng rác</strong> để xóa trang không cần
                      thiết.
                    </li>
                  </ul>
                </div>
              </div>

              <div className="border-t border-slate-200/80 bg-white p-4">
                {pages.length === 0 && (
                  <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5322D]" />
                    <span>Cần ít nhất 1 trang để xuất tệp PDF mới.</span>
                  </div>
                )}

                <motion.button
                  type="button"
                  disabled={pages.length === 0}
                  whileHover={pages.length > 0 ? { y: -1, scale: 1.01 } : undefined}
                  whileTap={pages.length > 0 ? { scale: 0.99 } : undefined}
                  onClick={handleExport}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-white shadow-[0_12px_28px_-8px_rgba(229,50,45,0.55)] transition-colors hover:bg-[#d32823] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
                >
                  <span className="flex items-center gap-2 text-base font-bold">
                    <span>Lưu &amp; Xuất PDF</span>
                    <ArrowRight className="h-4 w-4" />
                  </span>
                  <span className="rounded-xl bg-white/20 px-2.5 py-1 text-xs font-bold">
                    {pages.length} trang
                  </span>
                </motion.button>
              </div>
            </aside>
          </motion.div>
        )}

        {stage === 'processing' && (
          <motion.div
            key="org-processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProcessingView
              progress={progress}
              statusText={statusText}
              fileName={`Đang xuất ${pages.length} trang đã sắp xếp`}
            />
          </motion.div>
        )}

        {stage === 'done' && result && (
          <motion.div
            key="org-done"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="bg-dot-pattern flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12"
          >
            <div className="w-full max-w-xl rounded-3xl border border-slate-200/80 bg-white p-8 text-center shadow-[0_24px_60px_-15px_rgba(15,23,42,0.1)] sm:p-10">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 380, damping: 20 }}
                className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-emerald-50 text-emerald-500 ring-8 ring-emerald-50/70"
              >
                <CheckCircle2 className="h-11 w-11 stroke-[2.2]" />
              </motion.div>

              <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
                Xuất PDF mới thành công!
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Tài liệu đã được lưu theo đúng thứ tự và góc xoay của bạn (
                <strong>{result.pageCount} trang</strong> •{' '}
                {formatBytes(result.size)}).
              </p>

              <div className="mt-6 flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-left">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {result.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {result.pageCount} trang • {formatBytes(result.size)}
                  </p>
                </div>
              </div>

              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => triggerBytesDownload(result.bytes, result.name)}
                className="mt-6 inline-flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(229,50,45,0.5)] hover:bg-[#d32823]"
              >
                <Download className="h-5 w-5" />
                <span>Tải xuống {result.name}</span>
              </motion.button>

              <div className="mt-6 flex flex-col-reverse items-center justify-between gap-3 border-t border-slate-100 pt-6 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setStage('workspace')}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Quay lại chỉnh sửa</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetToUpload}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 sm:w-auto"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Chỉnh sửa tệp khác</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
