import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { saveAs } from 'file-saver';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FileUp,
  Loader2,
  RefreshCw,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { AppStage } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import { loadPdfProxy } from '../utils/pdfRenderer';
import {
  exportExcelSheetsToPdfBlob,
  generateSampleExcelBytes,
  parseExcelFile,
  type ParsedExcelSheet,
} from '../utils/excelToPdf';
import { cn } from '../utils/cn';
import { useUploadValidator } from '../hooks/useUploadValidator';
import { ProcessingView } from '../components/ProcessingView';

export function ExcelToPdfPage() {
  const { validateFiles, validateBeforeProcess, recordSuccess } =
    useUploadValidator('excel-to-pdf');
  const inputRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<AppStage>('upload');

  const [docInfo, setDocInfo] = useState<{
    fileName: string;
    baseName: string;
    fileSize: number;
    sheets: ParsedExcelSheet[];
  } | null>(null);

  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(
    'landscape'
  );
  const [pageSize, setPageSize] = useState<'a4' | 'letter'>('a4');
  const [fitWidth, setFitWidth] = useState(true);
  const [showGridlines, setShowGridlines] = useState(true);

  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [pdfResult, setPdfResult] = useState<{
    name: string;
    blob: Blob;
    pageCount: number;
    previewUrl: string | null;
    pdfUrl: string;
  } | null>(null);

  const resultUrlsRef = useRef<{ previewUrl: string | null; pdfUrl: string | null }>({
    previewUrl: null,
    pdfUrl: null,
  });

  const revokeResultUrls = useCallback(() => {
    if (resultUrlsRef.current.previewUrl) {
      URL.revokeObjectURL(resultUrlsRef.current.previewUrl);
      resultUrlsRef.current.previewUrl = null;
    }
    if (resultUrlsRef.current.pdfUrl) {
      URL.revokeObjectURL(resultUrlsRef.current.pdfUrl);
      resultUrlsRef.current.pdfUrl = null;
    }
  }, []);

  useEffect(() => {
    return () => revokeResultUrls();
  }, [revokeResultUrls]);

  const loadBuffer = useCallback(
    async (buffer: ArrayBuffer, fileName: string, fileSize: number) => {
      setErrorMessage(null);
      setIsLoading(true);
      // Yield briefly so the loading spinner paints immediately before parsing large spreadsheets
      await new Promise((r) => setTimeout(r, 20));
      try {
        const sheets = parseExcelFile(buffer);
        const baseName =
          fileName.replace(/\.(xlsx|xls|csv)$/i, '') || 'Bang_tinh';
        revokeResultUrls();
        setDocInfo({ fileName, baseName, fileSize, sheets });
        setActiveSheetIdx(0);
        setPdfResult(null);
        setStage('workspace');
      } catch (err) {
        console.error('Excel parse error:', err);
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Không thể đọc tệp bảng tính. Vui lòng kiểm tra lại định dạng.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [revokeResultUrls]
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
        setErrorMessage(
          'Vui lòng chọn tệp bảng tính định dạng .XLSX, .XLS hoặc .CSV.'
        );
        return;
      }
      if (!validateFiles([file])) return;
      setIsLoading(true);
      const buffer = await file.arrayBuffer();
      await loadBuffer(buffer, file.name, file.size);
    },
    [loadBuffer, validateFiles]
  );

  useEffect(() => {
    if (stage !== 'upload') return;
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      e.preventDefault();
      depth += 1;
      setIsDragging(true);
    };
    const onOver = (e: DragEvent) => e.preventDefault();
    const onLeave = (e: DragEvent) => {
      e.preventDefault();
      depth = Math.max(0, depth - 1);
      if (depth === 0) setIsDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setIsDragging(false);
      const f = e.dataTransfer?.files?.[0];
      if (f) handleFileSelected(f);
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
  }, [stage, handleFileSelected]);

  const handleLoadSample = async () => {
    setErrorMessage(null);
    setIsGeneratingSample(true);
    try {
      const sample = generateSampleExcelBytes();
      const ab = sample.bytes.buffer.slice(
        sample.bytes.byteOffset,
        sample.bytes.byteOffset + sample.bytes.byteLength
      ) as ArrayBuffer;
      await loadBuffer(ab, sample.fileName, sample.bytes.byteLength);
    } catch (err) {
      console.error('Sample Excel error:', err);
      setErrorMessage('Không thể tạo file Excel mẫu.');
    } finally {
      setIsGeneratingSample(false);
    }
  };

  const renderFirstPdfPagePreview = async (blob: Blob): Promise<string | null> => {
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const proxy = await loadPdfProxy(bytes);
      try {
        const page = await proxy.getPage(1);
        const unscaled = page.getViewport({ scale: 1 });
        const scale = Math.min(1.5, Math.max(0.5, 560 / unscaled.width));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        const previewBlob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88)
        );
        canvas.width = 0;
        canvas.height = 0;
        return previewBlob ? URL.createObjectURL(previewBlob) : null;
      } finally {
        await proxy.destroy().catch(() => {});
      }
    } catch {
      return null;
    }
  };

  const handleConvert = async () => {
    if (!docInfo) return;
    if (!validateBeforeProcess()) return;
    revokeResultUrls();
    setStage('processing');
    setProgress(5);
    setStatusText('Đang chuẩn bị chuyển đổi bảng tính Excel sang PDF...');
    try {
      const exported = await exportExcelSheetsToPdfBlob(
        docInfo.sheets,
        { orientation, pageSize, fitWidth, showGridlines },
        (pct, text) => {
          setProgress(pct);
          setStatusText(text);
        }
      );
      const previewUrl = await renderFirstPdfPagePreview(exported.blob);
      const pdfUrl = URL.createObjectURL(exported.blob);
      resultUrlsRef.current = { previewUrl, pdfUrl };

      setPdfResult({
        name: `${docInfo.baseName}.pdf`,
        blob: exported.blob,
        pageCount: exported.pageCount,
        previewUrl,
        pdfUrl,
      });
      recordSuccess(docInfo.fileName, docInfo.fileSize);
      setStage('done');
    } catch (err) {
      console.error('Excel to PDF error:', err);
      setErrorMessage('Đã xảy ra lỗi khi xuất PDF từ bảng tính Excel.');
      setStage('workspace');
    }
  };

  const handleReset = () => {
    revokeResultUrls();
    setDocInfo(null);
    setPdfResult(null);
    setErrorMessage(null);
    setStage('upload');
  };

  const activeSheet = docInfo?.sheets[activeSheetIdx] ?? null;

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileSelected(f);
          e.target.value = '';
        }}
      />

      <AnimatePresence mode="wait">
        {stage === 'upload' && (
          <motion.section
            key="xls-upload"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="bg-dot-pattern flex min-h-[calc(100vh-4rem)] flex-col items-center justify-center px-4 py-12"
          >
            <div className="mx-auto flex w-full max-w-3xl flex-col items-center text-center">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-200/80 bg-white/90 px-3.5 py-1 text-xs font-semibold text-emerald-700 shadow-xs">
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Hỗ trợ .XLSX, .XLS &amp; .CSV • Dàn trang vừa khít</span>
              </div>

              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
                Chuyển Excel sang{' '}
                <span className="bg-gradient-to-r from-emerald-600 to-[#E5322D] bg-clip-text text-transparent">
                  file PDF
                </span>
              </h1>

              <p className="mt-4 max-w-2xl text-base text-slate-600 sm:text-lg">
                Đọc dữ liệu từ các sheet Excel/CSV, xem trước dạng bảng tính sạch
                sẽ và xuất ra tài liệu PDF vừa khít chiều rộng trang.
              </p>

              <motion.div
                animate={{ scale: isDragging ? 1.02 : 1 }}
                className={cn(
                  'mt-9 w-full rounded-3xl border-2 border-dashed bg-white/95 p-8 shadow-lg sm:p-11',
                  isDragging
                    ? 'border-[#E5322D] bg-rose-50/70'
                    : 'border-slate-300'
                )}
              >
                <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                  {isLoading || isGeneratingSample ? (
                    <Loader2 className="h-7 w-7 animate-spin" />
                  ) : (
                    <FileUp className="h-7 w-7" />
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
                  <FileUp className="h-5 w-5" />
                  <span>Chọn tệp Excel (.xlsx / .xls / .csv)</span>
                </motion.button>

                <p className="mt-3 text-sm text-slate-500">
                  Hoặc kéo thả tệp bảng tính vào khung này
                </p>

                <button
                  type="button"
                  disabled={isLoading || isGeneratingSample}
                  onClick={handleLoadSample}
                  className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700"
                >
                  <Sparkles className="h-4 w-4 text-emerald-600" />
                  <span>Dùng thử với file Excel mẫu (2 sheet)</span>
                </button>

                {errorMessage && (
                  <div className="mx-auto mt-5 flex max-w-lg items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-left text-sm text-rose-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5322D]" />
                    <span>{errorMessage}</span>
                  </div>
                )}
              </motion.div>
            </div>
          </motion.section>
        )}

        {stage === 'workspace' && docInfo && activeSheet && (
          <motion.div
            key="xls-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            {/* Left 70%: Spreadsheet Preview */}
            <div className="flex w-full flex-col bg-slate-50/70 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <FileSpreadsheet className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {docInfo.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {docInfo.sheets.length} trang tính (sheet) •{' '}
                      {formatBytes(docInfo.fileSize)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-rose-200 hover:text-[#E5322D] disabled:opacity-60"
                >
                  {isLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E5322D]" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <span>{isLoading ? 'Đang đọc tệp...' : 'Đổi file Excel khác'}</span>
                </button>
              </div>

              {/* Sheet Tabs */}
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/70 bg-slate-100/70 px-4 py-2.5 sm:px-6">
                {docInfo.sheets.map((s, idx) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => setActiveSheetIdx(idx)}
                    className={cn(
                      'cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all',
                      activeSheetIdx === idx
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    )}
                  >
                    {s.name} ({s.rowCount} hàng)
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-auto p-4 sm:p-6">
                <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs sm:p-6">
                  <h3 className="mb-3 text-sm font-extrabold text-emerald-700">
                    {activeSheet.name}
                  </h3>
                  <div className="overflow-x-auto">
                    <table
                      className={cn(
                        'w-full border-collapse text-left text-xs',
                        fitWidth && 'table-fixed'
                      )}
                    >
                      <tbody>
                        {activeSheet.rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={
                              rIdx === 0
                                ? 'bg-emerald-50 font-bold text-emerald-900'
                                : rIdx % 2 === 1
                                  ? 'bg-white'
                                  : 'bg-slate-50/60'
                            }
                          >
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className={cn(
                                  'px-3 py-2 align-top break-words',
                                  showGridlines && 'border border-slate-200'
                                )}
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>

            {/* Right 30% Settings Sidebar */}
            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-5">
                <h2 className="text-base font-extrabold text-slate-900">
                  Cấu hình xuất bảng tính PDF
                </h2>
                <p className="text-xs text-slate-500">
                  Sẽ xuất toàn bộ {docInfo.sheets.length} sheet sang PDF
                </p>
              </div>

              <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Hướng trang
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'portrait' as const, label: 'Dọc (Portrait)' },
                      { id: 'landscape' as const, label: 'Ngang (Landscape)' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setOrientation(opt.id)}
                        className={cn(
                          'cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition-all',
                          orientation === opt.id
                            ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Khổ giấy
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'a4' as const, label: 'Khổ A4' },
                      { id: 'letter' as const, label: 'Khổ Letter' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPageSize(opt.id)}
                        className={cn(
                          'cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition-all',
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

                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                  <input
                    type="checkbox"
                    checked={fitWidth}
                    onChange={(e) => setFitWidth(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#E5322D]"
                  />
                  <span className="text-xs leading-relaxed font-medium text-slate-700">
                    Vừa khít toàn bộ các cột trong chiều rộng trang PDF
                  </span>
                </label>

                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                  <input
                    type="checkbox"
                    checked={showGridlines}
                    onChange={(e) => setShowGridlines(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#E5322D]"
                  />
                  <span className="text-xs leading-relaxed font-medium text-slate-700">
                    Hiển thị đường kẻ lưới bảng tính (Gridlines)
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
                    {docInfo.sheets.length} sheet
                  </span>
                </motion.button>
              </div>
            </aside>
          </motion.div>
        )}

        {stage === 'processing' && docInfo && (
          <motion.div
            key="xls-processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProcessingView
              progress={progress}
              statusText={statusText}
              fileName={docInfo.fileName}
              title="PDF VIỆT PRO đang chuyển bảng tính Excel sang PDF..."
            />
          </motion.div>
        )}

        {stage === 'done' && pdfResult && (
          <motion.div
            key="xls-done"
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
                Chuyển Excel sang PDF thành công!
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                <strong>{pdfResult.pageCount} trang PDF</strong> • Dung lượng:{' '}
                <strong>{formatBytes(pdfResult.blob.size)}</strong>
              </p>

              {/* Visual Page-1 Preview of Exported PDF */}
              {pdfResult.previewUrl && (
                <div className="mt-6 rounded-2xl border border-slate-200/90 bg-slate-50/80 p-4">
                  <div className="mb-2.5 flex items-center justify-between text-xs font-semibold text-slate-600">
                    <span>Xem trước Trang 1 của tệp PDF đã xuất</span>
                    <a
                      href={pdfResult.pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-[#E5322D] hover:underline"
                    >
                      <span>Mở xem PDF</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
                    <img
                      src={pdfResult.previewUrl}
                      alt="Xem trước trang 1 tệp PDF xuất từ Excel"
                      className="mx-auto max-h-72 w-auto object-contain"
                    />
                  </div>
                </div>
              )}

              <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-left">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {pdfResult.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {docInfo?.sheets.length} sheet • {pdfResult.pageCount} trang •{' '}
                      {orientation === 'landscape' ? 'Ngang' : 'Dọc'}
                    </p>
                  </div>
                </div>
              </div>

              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => saveAs(pdfResult.blob, pdfResult.name)}
                className="mt-6 inline-flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(229,50,45,0.5)] hover:bg-[#d32823]"
              >
                <Download className="h-5 w-5" />
                <span>Tải xuống {pdfResult.name}</span>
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
                  onClick={handleReset}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 sm:w-auto"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Chuyển tệp khác</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
