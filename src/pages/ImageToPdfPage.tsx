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
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FilePlus2,
  FileText,
  FolderArchive,
  GripVertical,
  ImagePlus,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { AppStage } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import {
  convertImagesToPdf,
  downloadImagePdfOutput,
  downloadImagePdfOutputsZip,
  generateSampleImages,
  loadImageItem,
  type ImagePdfOutput,
  type ImageSourceItem,
  type PageMarginPreset,
  type PageOrientation,
  type PageSizePreset,
} from '../utils/imageToPdf';
import { cn } from '../utils/cn';
import { useUploadValidator } from '../hooks/useUploadValidator';
import { ProcessingView } from '../components/ProcessingView';

interface LivePreviewCardProps {
  item: ImageSourceItem;
  index: number;
  orientation: PageOrientation;
  pageSize: PageSizePreset;
  margin: PageMarginPreset;
  onRemove: (id: string) => void;
}

function getPaperAspectClass(
  pageSize: PageSizePreset,
  orientation: PageOrientation,
  imgW: number,
  imgH: number
): string {
  if (pageSize === 'fit') {
    return imgW > imgH ? 'aspect-[4/3]' : 'aspect-[3/4]';
  }
  if (pageSize === 'letter') {
    return orientation === 'landscape'
      ? 'aspect-[11/8.5]'
      : 'aspect-[8.5/11]';
  }
  return orientation === 'landscape'
    ? 'aspect-[297/210]'
    : 'aspect-[210/297]';
}

function getMarginPaddingClass(margin: PageMarginPreset): string {
  if (margin === 'none') return 'p-0';
  if (margin === 'small') return 'p-2.5';
  return 'p-6';
}

function SortableImagePaperCard({
  item,
  index,
  orientation,
  pageSize,
  margin,
  onRemove,
}: LivePreviewCardProps) {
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

  const aspectClass = getPaperAspectClass(
    pageSize,
    orientation,
    item.width,
    item.height
  );
  const paddingClass = getMarginPaddingClass(margin);

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={cn(
        'group flex cursor-grab flex-col rounded-2xl border bg-white p-3 shadow-xs transition-shadow hover:border-cyan-300 hover:shadow-md active:cursor-grabbing',
        isDragging ? 'z-30 opacity-40 ring-2 ring-[#E5322D]' : 'border-slate-200/90'
      )}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold text-slate-800">
          <GripVertical className="h-3.5 w-3.5 text-slate-400" />
          <span>Trang #{index + 1}</span>
        </span>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(item.id);
          }}
          aria-label={`Xóa ${item.fileName}`}
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-[#E5322D]"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Live Paper Aspect & Margin Preview */}
      <div className="flex flex-1 items-center justify-center rounded-xl bg-slate-100/80 p-3">
        <div
          className={cn(
            'flex w-full items-center justify-center overflow-hidden rounded-lg border border-slate-200/90 bg-white shadow-sm transition-all duration-200',
            aspectClass,
            paddingClass
          )}
        >
          <img
            src={item.previewUrl}
            alt={item.fileName}
            draggable={false}
            className="h-full w-full object-contain"
          />
        </div>
      </div>

      <div className="mt-2.5 min-w-0">
        <p className="truncate text-xs font-bold text-slate-900" title={item.fileName}>
          {item.fileName}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-500">
          {item.width}×{item.height} • {formatBytes(item.fileSize)}
        </p>
      </div>
    </div>
  );
}

export function ImageToPdfPage() {
  const { validateFiles, validateBeforeProcess, recordSuccess } =
    useUploadValidator('image-to-pdf');
  const inputRef = useRef<HTMLInputElement>(null);
  const addInputRef = useRef<HTMLInputElement>(null);

  const [stage, setStage] = useState<AppStage>('upload');
  const [items, setItems] = useState<ImageSourceItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  const [orientation, setOrientation] = useState<PageOrientation>('portrait');
  const [pageSize, setPageSize] = useState<PageSizePreset>('a4');
  const [margin, setMargin] = useState<PageMarginPreset>('small');
  const [mergeAll, setMergeAll] = useState(true);

  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [isDraggingWindow, setIsDraggingWindow] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [outputs, setOutputs] = useState<ImagePdfOutput[]>([]);

  const itemsRef = useRef<ImageSourceItem[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    };
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleFilesSelected = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      const valid = files.filter(
        (f) =>
          /\.(jpe?g|png|webp)$/i.test(f.name) ||
          ['image/jpeg', 'image/png', 'image/webp'].includes(f.type)
      );
      if (valid.length === 0) {
        setErrorMessage(
          'Vui lòng chọn tệp ảnh định dạng JPG, JPEG, PNG hoặc WEBP.'
        );
        return;
      }
      if (
        !validateFiles(valid, {
          existingCount: itemsRef.current.length,
          isBatchTool: true,
        })
      ) {
        return;
      }

      setErrorMessage(null);
      setIsLoading(true);
      try {
        const loaded = await Promise.all(
          valid.map((file, idx) => loadImageItem(file, idx))
        );
        setItems((prev) => [...prev, ...loaded]);
        setStage('workspace');
      } catch (err) {
        console.error('Image load error:', err);
        setErrorMessage('Không thể đọc một hoặc nhiều tệp ảnh đã chọn.');
      } finally {
        setIsLoading(false);
      }
    },
    [validateFiles]
  );

  useEffect(() => {
    if (stage !== 'upload') return;
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      e.preventDefault();
      depth += 1;
      setIsDraggingWindow(true);
    };
    const onOver = (e: DragEvent) => e.preventDefault();
    const onLeave = (e: DragEvent) => {
      e.preventDefault();
      depth = Math.max(0, depth - 1);
      if (depth === 0) setIsDraggingWindow(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setIsDraggingWindow(false);
      if (e.dataTransfer?.files?.length) {
        handleFilesSelected(e.dataTransfer.files);
      }
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [stage, handleFilesSelected]);

  const handleLoadSamples = async () => {
    setErrorMessage(null);
    setIsGeneratingSample(true);
    try {
      const samples = await generateSampleImages();
      setItems(samples);
      setStage('workspace');
    } catch (err) {
      console.error('Sample images error:', err);
      setErrorMessage('Không thể tạo bộ ảnh mẫu. Vui lòng thử lại.');
    } finally {
      setIsGeneratingSample(false);
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    if (over && active.id !== over.id) {
      setItems((prev) => {
        const oldIdx = prev.findIndex((i) => i.id === active.id);
        const newIdx = prev.findIndex((i) => i.id === over.id);
        return arrayMove(prev, oldIdx, newIdx);
      });
    }
  };

  const handleRemove = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      const next = prev.filter((i) => i.id !== id);
      if (next.length === 0) setStage('upload');
      return next;
    });
  };

  const handleClearAll = () => {
    items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    setItems([]);
    setOutputs([]);
    setErrorMessage(null);
    setStage('upload');
  };

  const handleConvert = async () => {
    if (items.length === 0) return;
    if (!validateBeforeProcess()) return;
    setStage('processing');
    setProgress(5);
    setStatusText('Đang chuẩn bị tạo tệp PDF từ hình ảnh...');
    try {
      const res = await convertImagesToPdf(
        items,
        { orientation, pageSize, margin, mergeAll },
        (pct, text) => {
          setProgress(pct);
          setStatusText(text);
        }
      );
      setOutputs(res);
      recordSuccess(
        items.length === 1
          ? items[0].fileName
          : `${items[0].fileName} (+${items.length - 1} ảnh)`,
        items.reduce((acc, it) => acc + it.fileSize, 0)
      );
      setStage('done');
    } catch (err) {
      console.error('Image to PDF error:', err);
      setErrorMessage('Đã xảy ra lỗi khi tạo tệp PDF từ ảnh. Vui lòng thử lại.');
      setStage('workspace');
    }
  };

  const handlePrimaryDownload = async () => {
    if (outputs.length === 0) return;
    if (outputs.length === 1) {
      downloadImagePdfOutput(outputs[0]);
      return;
    }
    try {
      setIsZipping(true);
      await downloadImagePdfOutputsZip(outputs);
    } finally {
      setIsZipping(false);
    }
  };

  const activeItem = items.find((i) => i.id === activeId) ?? null;

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={addInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />

      <AnimatePresence mode="wait">
        {stage === 'upload' && (
          <motion.section
            key="i2p-upload"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="bg-dot-pattern relative flex min-h-[calc(100vh-4rem)] flex-col items-center justify-center px-4 py-12"
          >
            <div className="mx-auto flex w-full max-w-3xl flex-col items-center text-center">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-rose-200/80 bg-white/90 px-3.5 py-1 text-xs font-semibold text-[#E5322D] shadow-xs">
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Hỗ trợ JPG, JPEG, PNG &amp; WEBP • Xem trước khổ giấy</span>
              </div>

              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
                Chuyển Ảnh sang{' '}
                <span className="bg-gradient-to-r from-[#E5322D] to-[#F43F5E] bg-clip-text text-transparent">
                  file PDF
                </span>
              </h1>

              <p className="mt-4 max-w-2xl text-base text-slate-600 sm:text-lg">
                Kéo thả nhiều hình ảnh, sắp xếp thứ tự, tùy chỉnh khổ giấy A4/Letter
                và lề trang trực quan trước khi xuất thành PDF hoàn chỉnh.
              </p>

              <motion.div
                animate={{ scale: isDraggingWindow ? 1.02 : 1 }}
                className={cn(
                  'mt-9 w-full rounded-3xl border-2 border-dashed bg-white/95 p-8 shadow-lg sm:p-11',
                  isDraggingWindow
                    ? 'border-[#E5322D] bg-rose-50/70'
                    : 'border-slate-300'
                )}
              >
                <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 text-[#E5322D]">
                  {isLoading || isGeneratingSample ? (
                    <Loader2 className="h-7 w-7 animate-spin" />
                  ) : (
                    <ImagePlus className="h-7 w-7" />
                  )}
                </div>

                <motion.button
                  type="button"
                  disabled={isLoading || isGeneratingSample}
                  whileHover={{ y: -2, scale: 1.015 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(229,50,45,0.55)] hover:bg-[#d32823] disabled:opacity-60"
                >
                  <ImagePlus className="h-5 w-5" />
                  <span>Chọn tệp hình ảnh</span>
                </motion.button>

                <p className="mt-3 text-sm text-slate-500">
                  Hỗ trợ chọn nhiều ảnh .JPG, .PNG, .WEBP hoặc kéo thả vào khung
                </p>

                <button
                  type="button"
                  disabled={isLoading || isGeneratingSample}
                  onClick={handleLoadSamples}
                  className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-[#E5322D]"
                >
                  <span>Dùng thử với 3 ảnh mẫu</span>
                </button>

                {errorMessage && (
                  <p className="mt-4 text-sm font-medium text-[#E5322D]">
                    {errorMessage}
                  </p>
                )}
              </motion.div>
            </div>
          </motion.section>
        )}

        {stage === 'workspace' && (
          <motion.div
            key="i2p-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            {/* Left 70% Live Preview Grid */}
            <div className="flex w-full flex-col bg-slate-50/70 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Xem trước bố cục trang PDF ({items.length} ảnh)
                  </p>
                  <p className="text-xs text-slate-500">
                    Kéo thả để sắp xếp • Khung giấy cập nhật trực tiếp theo cài đặt bên phải
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) =>
                        [...prev].sort((a, b) =>
                          a.fileName.localeCompare(b.fileName, 'vi')
                        )
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowDownAZ className="h-3.5 w-3.5" />
                    <span>Sắp xếp A-Z</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-[#E5322D] hover:bg-rose-100"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    <span>+ Thêm ảnh</span>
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
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
                      {items.map((item, idx) => (
                        <SortableImagePaperCard
                          key={item.id}
                          item={item}
                          index={idx}
                          orientation={orientation}
                          pageSize={pageSize}
                          margin={margin}
                          onRemove={handleRemove}
                        />
                      ))}
                    </div>
                  </SortableContext>

                  <DragOverlay>
                    {activeItem && (
                      <div className="w-48 rounded-2xl border-2 border-[#E5322D] bg-white p-3 shadow-2xl">
                        <img
                          src={activeItem.previewUrl}
                          alt=""
                          className="h-40 w-full rounded-lg object-contain"
                        />
                      </div>
                    )}
                  </DragOverlay>
                </DndContext>
              </div>
            </div>

            {/* Right 30% Live Paper Settings Sidebar */}
            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-5">
                <h2 className="text-base font-extrabold text-slate-900">
                  Tùy chỉnh trang PDF
                </h2>
                <p className="text-xs text-slate-500">
                  Mọi thay đổi được hiển thị trực tiếp trên lưới ảnh
                </p>
              </div>

              <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
                {/* Orientation */}
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Hướng trang
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={pageSize === 'fit'}
                      onClick={() => setOrientation('portrait')}
                      className={cn(
                        'cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition-all disabled:cursor-not-allowed disabled:opacity-45',
                        orientation === 'portrait' && pageSize !== 'fit'
                          ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      Dọc (Portrait)
                    </button>
                    <button
                      type="button"
                      disabled={pageSize === 'fit'}
                      onClick={() => setOrientation('landscape')}
                      className={cn(
                        'cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition-all disabled:cursor-not-allowed disabled:opacity-45',
                        orientation === 'landscape' && pageSize !== 'fit'
                          ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      Ngang (Landscape)
                    </button>
                  </div>
                </div>

                {/* Page Size */}
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Kích thước trang
                  </p>
                  <div className="space-y-2">
                    {[
                      { id: 'a4' as const, label: 'Khổ A4 tiêu chuẩn (210 × 297 mm)' },
                      { id: 'letter' as const, label: 'Khổ Letter (8.5 × 11 in)' },
                      { id: 'fit' as const, label: 'Vừa khít kích thước ảnh' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPageSize(opt.id)}
                        className={cn(
                          'w-full cursor-pointer rounded-xl border px-3.5 py-2.5 text-left text-xs font-bold transition-all',
                          pageSize === opt.id
                            ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Margin */}
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Lề trang (Margin)
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'none' as const, label: 'Không lề' },
                      { id: 'small' as const, label: 'Lề nhỏ' },
                      { id: 'large' as const, label: 'Lề lớn' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMargin(opt.id)}
                        className={cn(
                          'cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition-all',
                          margin === opt.id
                            ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Merge All Checkbox */}
                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                  <input
                    type="checkbox"
                    checked={mergeAll}
                    onChange={(e) => setMergeAll(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#E5322D]"
                  />
                  <span className="text-xs leading-relaxed font-medium text-slate-700">
                    Gộp tất cả ảnh thành một tệp PDF duy nhất
                  </span>
                </label>
              </div>

              <div className="border-t border-slate-200/80 bg-white p-4">
                <motion.button
                  type="button"
                  whileHover={{ y: -1, scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={handleConvert}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-white shadow-[0_12px_28px_-8px_rgba(229,50,45,0.55)] hover:bg-[#d32823]"
                >
                  <span className="flex items-center gap-2 text-base font-bold">
                    <span>Chuyển sang PDF</span>
                    <ArrowRight className="h-4 w-4" />
                  </span>
                  <span className="rounded-xl bg-white/20 px-2.5 py-1 text-xs font-bold">
                    {mergeAll ? '1 tệp PDF' : `${items.length} tệp PDF`}
                  </span>
                </motion.button>
              </div>
            </aside>
          </motion.div>
        )}

        {stage === 'processing' && (
          <motion.div
            key="i2p-processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProcessingView
              progress={progress}
              statusText={statusText}
              fileName={`Đang đóng gói ${items.length} ảnh thành PDF`}
            />
          </motion.div>
        )}

        {stage === 'done' && (
          <motion.div
            key="i2p-done"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="bg-dot-pattern flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12"
          >
            <div className="w-full max-w-2xl rounded-3xl border border-slate-200/80 bg-white p-7 text-center shadow-[0_24px_60px_-15px_rgba(15,23,42,0.1)] sm:p-10">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 380, damping: 20 }}
                className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-emerald-50 text-emerald-500 ring-8 ring-emerald-50/70"
              >
                <CheckCircle2 className="h-11 w-11 stroke-[2.2]" />
              </motion.div>

              <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
                Chuyển Ảnh sang PDF thành công!
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Đã tạo <strong>{outputs.length}</strong> tệp PDF từ {items.length}{' '}
                hình ảnh của bạn.
              </p>

              <motion.button
                type="button"
                disabled={isZipping}
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.985 }}
                onClick={handlePrimaryDownload}
                className="mt-6 inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(229,50,45,0.5)] hover:bg-[#d32823]"
              >
                {isZipping ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : outputs.length > 1 ? (
                  <FolderArchive className="h-5 w-5" />
                ) : (
                  <Download className="h-5 w-5" />
                )}
                <span>
                  {outputs.length > 1
                    ? 'Tải xuống tất cả (.ZIP)'
                    : `Tải xuống ${outputs[0]?.name ?? 'PDF'}`}
                </span>
              </motion.button>

              {outputs.length > 1 && (
                <div className="custom-scrollbar mt-6 max-h-60 space-y-2 overflow-y-auto border-t border-slate-100 pt-5 text-left">
                  {outputs.map((out) => (
                    <div
                      key={out.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FileText className="h-4 w-4 shrink-0 text-[#E5322D]" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900">
                            {out.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatBytes(out.size)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => downloadImagePdfOutput(out)}
                        className="shrink-0 cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-rose-200 hover:text-[#E5322D]"
                      >
                        Tải xuống
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-7 flex flex-col-reverse items-center justify-between gap-3 border-t border-slate-100 pt-6 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setStage('workspace')}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Quay lại chỉnh sửa</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 sm:w-auto"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Chuyển bộ ảnh khác</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
