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
import {
  ArrowDownAZ,
  ArrowUpZA,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Combine,
  Download,
  FilePlus2,
  GripVertical,
  RefreshCw,
  Trash2,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import type { AppStage } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import {
  loadMergeFileItem,
  mergePdfFiles,
  triggerBytesDownload,
  type MergeFileItem,
  type MergeResult,
} from '../utils/pdfMerger';
import { generateMultipleSamplePdfs } from '../utils/samplePdf';
import { usePendingFiles } from '../context/PendingFileContext';
import { useUploadValidator } from '../hooks/useUploadValidator';
import { cn } from '../utils/cn';
import { HeroUpload } from '../components/HeroUpload';
import { ProcessingView } from '../components/ProcessingView';

interface SortableMergeCardProps {
  item: MergeFileItem;
  index: number;
  onRemove: (id: string) => void;
}

function SortableMergeCard({ item, index, onRemove }: SortableMergeCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={cn(
        'group relative flex cursor-grab flex-col rounded-2xl border bg-white p-3 shadow-xs transition-shadow hover:border-rose-300 hover:shadow-md active:cursor-grabbing',
        isDragging ? 'z-30 opacity-40 ring-2 ring-[#E5322D]' : 'border-slate-200/90'
      )}
    >
      {/* Order Badge + Drag Handle + Remove */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-extrabold text-[#E5322D]">
          <GripVertical className="h-3.5 w-3.5" />
          <span>#{index + 1}</span>
        </span>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(item.id);
          }}
          title={`Xóa ${item.fileName}`}
          aria-label={`Xóa ${item.fileName}`}
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-[#E5322D]"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* First Page Thumbnail */}
      <div className="relative flex aspect-[210/297] w-full items-center justify-center overflow-hidden rounded-xl border border-slate-100 bg-slate-50">
        <img
          src={item.thumbnailUrl}
          alt={`Trang đầu của ${item.fileName}`}
          draggable={false}
          className="h-full w-full object-contain"
        />
      </div>

      {/* File Meta */}
      <div className="mt-2.5 min-w-0">
        <p
          className="truncate text-xs font-bold text-slate-900"
          title={item.fileName}
        >
          {item.fileName}
        </p>
        <p className="mt-0.5 text-[11px] font-medium text-slate-500">
          {item.pageCount} trang • {formatBytes(item.fileSize)}
        </p>
      </div>
    </div>
  );
}

export function MergePdfPage() {
  const { consumePendingFiles } = usePendingFiles();
  const {
    validateFiles,
    validatePageCount,
    validateBeforeProcess,
    recordSuccess,
  } = useUploadValidator('merge');
  const addInputRef = useRef<HTMLInputElement>(null);

  const [stage, setStage] = useState<AppStage>('upload');
  const [items, setItems] = useState<MergeFileItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [result, setResult] = useState<MergeResult | null>(null);

  const itemsRef = useRef<MergeFileItem[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((it) => URL.revokeObjectURL(it.thumbnailUrl));
    };
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const appendRawDocuments = useCallback(
    async (docs: Array<{ name: string; size: number; bytes: Uint8Array }>) => {
      setErrorMessage(null);
      setIsLoading(true);
      try {
        const loaded: MergeFileItem[] = [];
        for (let i = 0; i < docs.length; i++) {
          const doc = docs[i];
          const item = await loadMergeFileItem(
            doc.bytes,
            doc.name,
            doc.size,
            i
          );
          if (!validatePageCount(item.pageCount)) {
            loaded.forEach((it) => URL.revokeObjectURL(it.thumbnailUrl));
            URL.revokeObjectURL(item.thumbnailUrl);
            return;
          }
          loaded.push(item);
        }
        setItems((prev) => [...prev, ...loaded]);
        setStage('workspace');
      } catch (err) {
        console.error('Merge load error:', err);
        setErrorMessage(
          'Một hoặc nhiều tệp PDF bị lỗi hoặc đang đặt mật khẩu bảo vệ. Vui lòng kiểm tra lại.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [validatePageCount]
  );

  const handleFilesSelected = useCallback(
    async (files: File[]) => {
      const validPdfs = files.filter(
        (f) =>
          f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
      );
      if (validPdfs.length === 0) {
        setErrorMessage('Vui lòng chọn các tệp có định dạng .PDF hợp lệ.');
        return;
      }
      if (
        !validateFiles(validPdfs, {
          existingCount: itemsRef.current.length,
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
      await appendRawDocuments(docs);
    },
    [appendRawDocuments, validateFiles]
  );

  useEffect(() => {
    const pending = consumePendingFiles();
    if (pending.length > 0) {
      handleFilesSelected(pending);
    }
  }, [consumePendingFiles, handleFilesSelected]);

  const handleLoadSamples = useCallback(async () => {
    setErrorMessage(null);
    setIsGeneratingSample(true);
    try {
      const samples = await generateMultipleSamplePdfs();
      await appendRawDocuments(
        samples.map((s) => ({
          name: s.name,
          size: s.bytes.byteLength,
          bytes: s.bytes,
        }))
      );
    } catch (err) {
      console.error('Sample merge error:', err);
      setErrorMessage('Không thể tạo bộ 3 file PDF mẫu. Vui lòng thử lại.');
    } finally {
      setIsGeneratingSample(false);
    }
  }, [appendRawDocuments]);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    if (over && active.id !== over.id) {
      setItems((prev) => {
        const oldIndex = prev.findIndex((i) => i.id === active.id);
        const newIndex = prev.findIndex((i) => i.id === over.id);
        return arrayMove(prev, oldIndex, newIndex);
      });
    }
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.thumbnailUrl);
      const next = prev.filter((i) => i.id !== id);
      if (next.length === 0) {
        setStage('upload');
      }
      return next;
    });
  };

  const handleClearAll = () => {
    items.forEach((it) => URL.revokeObjectURL(it.thumbnailUrl));
    setItems([]);
    setResult(null);
    setErrorMessage(null);
    setStage('upload');
  };

  const handleSort = (direction: 'az' | 'za') => {
    setItems((prev) =>
      [...prev].sort((a, b) =>
        direction === 'az'
          ? a.fileName.localeCompare(b.fileName, 'vi')
          : b.fileName.localeCompare(a.fileName, 'vi')
      )
    );
  };

  const handleMerge = async () => {
    if (items.length < 2) return;
    if (!validateBeforeProcess()) return;
    setStage('processing');
    setProgress(6);
    setStatusText('Đang chuẩn bị gộp tệp PDF...');
    try {
      const merged = await mergePdfFiles(items, (pct, text) => {
        setProgress(pct);
        setStatusText(text);
      });
      setResult(merged);
      recordSuccess(
        `${items[0].fileName} (+${items.length - 1} tệp)`,
        items.reduce((acc, it) => acc + it.fileSize, 0)
      );
      setStage('done');
    } catch (err) {
      console.error('Merge error:', err);
      setErrorMessage('Đã xảy ra lỗi khi gộp tệp PDF. Vui lòng thử lại.');
      setStage('workspace');
    }
  };

  const totalPages = items.reduce((acc, i) => acc + i.pageCount, 0);
  const totalSize = items.reduce((acc, i) => acc + i.fileSize, 0);
  const activeItem = items.find((i) => i.id === activeId) ?? null;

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
            handleFilesSelected(Array.from(e.target.files));
          }
          e.target.value = '';
        }}
      />

      <AnimatePresence mode="wait">
        {stage === 'upload' && (
          <motion.div
            key="merge-upload"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <HeroUpload
              multiple
              onFilesSelected={handleFilesSelected}
              onLoadSample={handleLoadSamples}
              isLoading={isLoading}
              isGeneratingSample={isGeneratingSample}
              errorMessage={errorMessage}
              eyebrow="Công cụ ghép nối tài liệu • Kéo thả sắp xếp thứ tự"
              titlePrefix="Gộp nhiều file PDF"
              titleAccent="thành một"
              subtitle="Kết hợp hợp đồng, báo cáo và phụ lục thành một tệp PDF hoàn chỉnh theo đúng thứ tự mong muốn chỉ trong vài giây."
              ctaLabel="Chọn nhiều tệp PDF"
              sampleLabel="Dùng thử với 3 file PDF mẫu"
            />
          </motion.div>
        )}

        {stage === 'workspace' && (
          <motion.div
            key="merge-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            {/* Left 70%: Sortable Files Grid */}
            <div className="flex w-full flex-col bg-slate-50/70 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Danh sách tệp chờ gộp ({items.length} tệp)
                  </p>
                  <p className="text-xs text-slate-500">
                    Tổng cộng <strong>{totalPages} trang</strong> •{' '}
                    {formatBytes(totalSize)} • Kéo thả thẻ để đổi vị trí
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSort('az')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowDownAZ className="h-3.5 w-3.5" />
                    <span>Sắp xếp A-Z</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSort('za')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowUpZA className="h-3.5 w-3.5" />
                    <span>Sắp xếp Z-A</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => addInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-[#E5322D] hover:bg-rose-100"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    <span>+ Thêm tệp PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-rose-200 hover:text-[#E5322D]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Xóa tất cả</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 p-4 sm:p-6">
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragStart={handleDragStart}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext
                    items={items.map((i) => i.id)}
                    strategy={rectSortingStrategy}
                  >
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
                      {items.map((item, idx) => (
                        <SortableMergeCard
                          key={item.id}
                          item={item}
                          index={idx}
                          onRemove={handleRemoveItem}
                        />
                      ))}

                      {/* Dashed Add More Card */}
                      <button
                        type="button"
                        onClick={() => addInputRef.current?.click()}
                        className="flex min-h-[260px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white/60 p-4 text-center text-slate-500 transition-all hover:border-[#E5322D] hover:bg-rose-50/40 hover:text-[#E5322D]"
                      >
                        <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-[#E5322D]">
                          <FilePlus2 className="h-5 w-5" />
                        </div>
                        <span className="text-xs font-bold">+ Thêm tệp PDF</span>
                        <span className="mt-1 text-[11px] text-slate-400">
                          Chọn từ máy tính
                        </span>
                      </button>
                    </div>
                  </SortableContext>

                  <DragOverlay>
                    {activeItem && (
                      <div className="w-48 rounded-2xl border-2 border-[#E5322D] bg-white p-3 shadow-2xl">
                        <div className="aspect-[210/297] overflow-hidden rounded-xl bg-slate-50">
                          <img
                            src={activeItem.thumbnailUrl}
                            alt=""
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <p className="mt-2 truncate text-xs font-bold text-slate-900">
                          {activeItem.fileName}
                        </p>
                      </div>
                    )}
                  </DragOverlay>
                </DndContext>
              </div>
            </div>

            {/* Right 30%: Merge Summary Sidebar */}
            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-[#E5322D]">
                    <Combine className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Cấu hình Gộp PDF
                    </h2>
                    <p className="text-xs text-slate-500">
                      Kéo thả các thẻ bên trái để đổi thứ tự
                    </p>
                  </div>
                </div>
              </div>

              <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto p-5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Số lượng tệp
                    </p>
                    <p className="mt-1 text-xl font-extrabold text-slate-900">
                      {items.length} tệp
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Tổng số trang
                    </p>
                    <p className="mt-1 text-xl font-extrabold text-slate-900">
                      {totalPages} trang
                    </p>
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Thứ tự gộp dự kiến
                  </p>
                  <div className="space-y-1.5">
                    {items.map((item, idx) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-slate-50/60 px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="font-extrabold text-[#E5322D]">
                            #{idx + 1}
                          </span>
                          <span className="truncate font-semibold text-slate-800">
                            {item.fileName}
                          </span>
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-500">
                          {item.pageCount} tr
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200/80 bg-white p-4">
                {items.length < 2 && (
                  <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      Vui lòng thêm ít nhất <strong>2 tệp PDF</strong> để thực
                      hiện gộp tài liệu.
                    </span>
                  </div>
                )}

                <motion.button
                  type="button"
                  disabled={items.length < 2}
                  whileHover={items.length >= 2 ? { y: -1, scale: 1.01 } : undefined}
                  whileTap={items.length >= 2 ? { scale: 0.99 } : undefined}
                  onClick={handleMerge}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-white shadow-[0_12px_28px_-8px_rgba(229,50,45,0.55)] transition-colors hover:bg-[#d32823] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
                >
                  <span className="flex items-center gap-2 text-base font-bold">
                    <Combine className="h-4.5 w-4.5" />
                    <span>Gộp PDF</span>
                    <ArrowRight className="h-4 w-4" />
                  </span>
                  <span className="rounded-xl bg-white/20 px-2.5 py-1 text-xs font-bold">
                    {totalPages} trang
                  </span>
                </motion.button>
              </div>
            </aside>
          </motion.div>
        )}

        {stage === 'processing' && (
          <motion.div
            key="merge-processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProcessingView
              progress={progress}
              statusText={statusText}
              fileName={`Đang gộp ${items.length} tệp PDF (${totalPages} trang)`}
            />
          </motion.div>
        )}

        {stage === 'done' && result && (
          <motion.div
            key="merge-done"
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
                Gộp file PDF thành công!
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Đã hợp nhất {items.length} tệp thành{' '}
                <strong className="text-slate-900">{result.pageCount} trang</strong>{' '}
                • Dung lượng {formatBytes(result.size)}
              </p>

              <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-left">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-[#E5322D]">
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
                  onClick={handleClearAll}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 sm:w-auto"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Gộp bộ tệp khác</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
