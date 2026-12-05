import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PDFDocument } from 'pdf-lib';
import type * as pdfjsLib from 'pdfjs-dist';
import type {
  AppStage,
  ExtractSubMode,
  PageRange,
  PdfDocumentMeta,
  RangeSubMode,
  SplitMode,
  SplitResultFile,
} from '../types/pdf';
import {
  computeOutputPlan,
  formatPagesToInput,
  parseExtractInput,
} from '../utils/pageParser';
import { loadPdfProxy, ThumbnailRenderQueue } from '../utils/pdfRenderer';
import { splitPdfDocument } from '../utils/pdfSplitter';
import { generateSamplePdfBytes } from '../utils/samplePdf';
import { usePendingFiles } from '../context/PendingFileContext';
import { useUploadValidator } from '../hooks/useUploadValidator';
import { HeroUpload } from '../components/HeroUpload';
import { PageGrid } from '../components/PageGrid';
import { SettingsSidebar } from '../components/SettingsSidebar';
import { ProcessingView } from '../components/ProcessingView';
import { ResultView } from '../components/ResultView';

function createInitialRanges(totalPages: number): PageRange[] {
  if (totalPages >= 4) {
    const mid = Math.ceil(totalPages / 2);
    return [
      { id: 'range-1', from: '1', to: String(mid) },
      { id: 'range-2', from: String(mid + 1), to: String(totalPages) },
    ];
  }
  return [{ id: 'range-1', from: '1', to: String(totalPages) }];
}

export function SplitPdfPage() {
  const { consumePendingFiles } = usePendingFiles();
  const {
    validateFiles,
    validatePageCount,
    validateBeforeProcess,
    recordSuccess,
  } = useUploadValidator('split');
  const [stage, setStage] = useState<AppStage>('upload');
  const [docMeta, setDocMeta] = useState<PdfDocumentMeta | null>(null);
  const [renderQueue, setRenderQueue] = useState<ThumbnailRenderQueue | null>(
    null
  );
  const pdfProxyRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const filePickerRef = useRef<HTMLInputElement>(null);

  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [splitMode, setSplitMode] = useState<SplitMode>('range');
  const [rangeSubMode, setRangeSubMode] = useState<RangeSubMode>('custom');
  const [customRanges, setCustomRanges] = useState<PageRange[]>([
    { id: 'range-1', from: '1', to: '1' },
  ]);
  const [fixedStepInput, setFixedStepInput] = useState('2');
  const [mergeRanges, setMergeRanges] = useState(false);

  const [extractSubMode, setExtractSubMode] = useState<ExtractSubMode>('select');
  const [extractInput, setExtractInput] = useState('1');
  const [mergeExtracted, setMergeExtracted] = useState(false);

  const [rotation, setRotation] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(2);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [resultFiles, setResultFiles] = useState<SplitResultFile[]>([]);

  const cleanupCurrentDocument = useCallback(() => {
    setRenderQueue((prev) => {
      prev?.destroy();
      return null;
    });
    if (pdfProxyRef.current) {
      pdfProxyRef.current.destroy().catch(() => {});
      pdfProxyRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupCurrentDocument();
    };
  }, [cleanupCurrentDocument]);

  const initializeFromBytes = useCallback(
    async (bytes: Uint8Array, fileName: string, fileSize: number) => {
      setUploadError(null);
      setIsLoadingFile(true);

      try {
        const pdfDoc = await PDFDocument.load(bytes);
        const totalPages = pdfDoc.getPageCount();
        if (totalPages < 1) {
          throw new Error('Tệp PDF không có trang nào.');
        }
        if (!validatePageCount(totalPages)) {
          return;
        }

        const proxy = await loadPdfProxy(bytes);

        cleanupCurrentDocument();
        pdfProxyRef.current = proxy;
        const queue = new ThumbnailRenderQueue(proxy);
        setRenderQueue(queue);

        const baseName = fileName.replace(/\.pdf$/i, '') || 'Tai_lieu';
        setDocMeta({
          fileName,
          baseName,
          fileSize,
          totalPages,
          bytes,
        });

        setSplitMode('range');
        setRangeSubMode('custom');
        setCustomRanges(createInitialRanges(totalPages));
        setFixedStepInput(totalPages >= 2 ? '2' : '1');
        setMergeRanges(false);
        setExtractSubMode('select');
        setExtractInput(totalPages >= 3 ? '1, 3' : '1');
        setMergeExtracted(false);
        setRotation(0);
        setResultFiles([]);
        setStage('workspace');
      } catch (err) {
        console.error('PDF load error:', err);
        const rawMsg = err instanceof Error ? err.message : '';
        if (rawMsg.toLowerCase().includes('encrypt')) {
          setUploadError(
            'Tệp PDF này đang được đặt mật khẩu bảo vệ. Vui lòng mở khóa tệp trước khi cắt.'
          );
        } else {
          setUploadError(
            'Không thể đọc tệp PDF này. Vui lòng kiểm tra tệp có đúng định dạng PDF hợp lệ hay không.'
          );
        }
      } finally {
        setIsLoadingFile(false);
      }
    },
    [cleanupCurrentDocument, validatePageCount]
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      const isPdf =
        file.type === 'application/pdf' ||
        file.name.toLowerCase().endsWith('.pdf');
      if (!isPdf) {
        setUploadError('Vui lòng chọn tệp có định dạng .PDF hợp lệ.');
        return;
      }
      if (!validateFiles([file])) return;

      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      await initializeFromBytes(bytes, file.name, file.size);
    },
    [initializeFromBytes, validateFiles]
  );

  // Auto-load file dropped on Homepage Smart Dropzone
  useEffect(() => {
    const pending = consumePendingFiles();
    if (pending.length > 0) {
      handleFileSelected(pending[0]);
    }
  }, [consumePendingFiles, handleFileSelected]);

  const handleLoadSample = useCallback(async () => {
    setUploadError(null);
    setIsGeneratingSample(true);
    try {
      const bytes = await generateSamplePdfBytes();
      await initializeFromBytes(
        bytes,
        'PDF_VIET_PRO_Mau_6_Trang.pdf',
        bytes.byteLength
      );
    } catch (err) {
      console.error('Sample PDF error:', err);
      setUploadError('Không thể tạo file PDF mẫu. Vui lòng thử lại.');
    } finally {
      setIsGeneratingSample(false);
    }
  }, [initializeFromBytes]);

  const totalPages = docMeta?.totalPages ?? 0;

  const plan = useMemo(
    () =>
      computeOutputPlan({
        totalPages,
        splitMode,
        rangeSubMode,
        customRanges,
        fixedStepInput,
        mergeRanges,
        extractSubMode,
        extractInput,
        mergeExtracted,
      }),
    [
      totalPages,
      splitMode,
      rangeSubMode,
      customRanges,
      fixedStepInput,
      mergeRanges,
      extractSubMode,
      extractInput,
      mergeExtracted,
    ]
  );

  const selectedPagesSet = useMemo(() => {
    if (!docMeta) return new Set<number>();
    if (extractSubMode === 'all') {
      return new Set(
        Array.from({ length: docMeta.totalPages }, (_, i) => i + 1)
      );
    }
    const parsed = parseExtractInput(extractInput, docMeta.totalPages);
    return new Set(parsed.pages);
  }, [docMeta, extractInput, extractSubMode]);

  const handleAddRange = () => {
    if (!docMeta) return;
    const lastRange = customRanges[customRanges.length - 1];
    const lastEnd = Number(lastRange?.to);
    const nextStart =
      Number.isInteger(lastEnd) && lastEnd >= 1 && lastEnd < docMeta.totalPages
        ? lastEnd + 1
        : 1;
    setCustomRanges((prev) => [
      ...prev,
      {
        id: `range-${Date.now()}-${prev.length + 1}`,
        from: String(nextStart),
        to: String(docMeta.totalPages),
      },
    ]);
  };

  const handleRemoveRange = (id: string) => {
    setCustomRanges((prev) =>
      prev.length > 1 ? prev.filter((r) => r.id !== id) : prev
    );
  };

  const handleUpdateRange = (
    id: string,
    field: 'from' | 'to',
    value: string
  ) => {
    setCustomRanges((prev) =>
      prev.map((r) => (r.id === id ? { ...r, [field]: value } : r))
    );
  };

  const handleToggleExtractPage = (pageNumber: number) => {
    if (!docMeta) return;
    if (extractSubMode === 'all') {
      const next = Array.from(
        { length: docMeta.totalPages },
        (_, i) => i + 1
      ).filter((p) => p !== pageNumber);
      setExtractSubMode('select');
      setExtractInput(formatPagesToInput(next));
      return;
    }

    const currentSet = new Set(selectedPagesSet);
    if (currentSet.has(pageNumber)) {
      currentSet.delete(pageNumber);
    } else {
      currentSet.add(pageNumber);
    }
    setExtractInput(formatPagesToInput(Array.from(currentSet)));
  };

  const handleQuickSelect = (preset: 'all' | 'none' | 'odd' | 'even') => {
    if (!docMeta) return;
    setExtractSubMode('select');
    if (preset === 'all') {
      const all = Array.from({ length: docMeta.totalPages }, (_, i) => i + 1);
      setExtractInput(formatPagesToInput(all));
    } else if (preset === 'none') {
      setExtractInput('');
    } else if (preset === 'odd') {
      const odds = Array.from(
        { length: docMeta.totalPages },
        (_, i) => i + 1
      ).filter((p) => p % 2 === 1);
      setExtractInput(formatPagesToInput(odds));
    } else {
      const evens = Array.from(
        { length: docMeta.totalPages },
        (_, i) => i + 1
      ).filter((p) => p % 2 === 0);
      setExtractInput(formatPagesToInput(evens));
    }
  };

  const handleExecuteSplit = async () => {
    if (!docMeta || !plan.isValid || plan.outputGroups.length === 0) return;
    if (!validateBeforeProcess()) return;

    setStage('processing');
    setProgress(5);
    setStatusText('Đang chuẩn bị tách tài liệu...');

    try {
      const files = await splitPdfDocument(
        docMeta.bytes,
        docMeta.baseName,
        plan.outputGroups,
        rotation,
        (pct, text) => {
          setProgress(pct);
          setStatusText(text);
        }
      );
      setResultFiles(files);
      recordSuccess(docMeta.fileName, docMeta.fileSize);
      setStage('done');
    } catch (err) {
      console.error('Split error:', err);
      setUploadError(
        'Đã xảy ra lỗi khi cắt tệp PDF. Vui lòng thử lại hoặc kiểm tra cấu hình trang.'
      );
      setStage('workspace');
    }
  };

  const handleResetToUpload = () => {
    cleanupCurrentDocument();
    setDocMeta(null);
    setResultFiles([]);
    setUploadError(null);
    setStage('upload');
  };

  return (
    <>
      <input
        ref={filePickerRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileSelected(file);
          e.target.value = '';
        }}
      />

      <AnimatePresence mode="wait">
        {stage === 'upload' && (
          <motion.div
            key="split-upload"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <HeroUpload
              onFileSelected={handleFileSelected}
              onLoadSample={handleLoadSample}
              isLoading={isLoadingFile}
              isGeneratingSample={isGeneratingSample}
              errorMessage={uploadError}
            />
          </motion.div>
        )}

        {stage === 'workspace' && docMeta && renderQueue && (
          <motion.div
            key="split-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            <div className="flex w-full lg:w-[70%]">
              <PageGrid
                meta={docMeta}
                renderQueue={renderQueue}
                splitMode={splitMode}
                extractSubMode={extractSubMode}
                visualGroups={plan.visualGroups}
                mergeRanges={mergeRanges}
                selectedPagesSet={selectedPagesSet}
                rotation={rotation}
                zoomLevel={zoomLevel}
                onZoomIn={() => setZoomLevel((z) => Math.min(4, z + 1))}
                onZoomOut={() => setZoomLevel((z) => Math.max(1, z - 1))}
                onRotateAll={() => setRotation((r) => (r + 90) % 360)}
                onChangeFile={() => filePickerRef.current?.click()}
                onToggleExtractPage={handleToggleExtractPage}
                onQuickSelect={handleQuickSelect}
              />
            </div>

            <SettingsSidebar
              totalPages={docMeta.totalPages}
              splitMode={splitMode}
              onSplitModeChange={setSplitMode}
              rangeSubMode={rangeSubMode}
              onRangeSubModeChange={setRangeSubMode}
              customRanges={customRanges}
              onAddRange={handleAddRange}
              onRemoveRange={handleRemoveRange}
              onUpdateRange={handleUpdateRange}
              fixedStepInput={fixedStepInput}
              onFixedStepChange={setFixedStepInput}
              mergeRanges={mergeRanges}
              onMergeRangesChange={setMergeRanges}
              extractSubMode={extractSubMode}
              onExtractSubModeChange={setExtractSubMode}
              extractInput={extractInput}
              onExtractInputChange={setExtractInput}
              mergeExtracted={mergeExtracted}
              onMergeExtractedChange={setMergeExtracted}
              plan={plan}
              onExecuteSplit={handleExecuteSplit}
            />
          </motion.div>
        )}

        {stage === 'processing' && docMeta && (
          <motion.div
            key="split-processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProcessingView
              progress={progress}
              statusText={statusText}
              fileName={docMeta.fileName}
            />
          </motion.div>
        )}

        {stage === 'done' && (
          <motion.div
            key="split-done"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ResultView
              files={resultFiles}
              onBackToEdit={() => setStage('workspace')}
              onStartOver={handleResetToUpload}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
