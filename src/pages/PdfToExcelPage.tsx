import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { saveAs } from 'file-saver';
import { PDFDocument } from 'pdf-lib';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  RefreshCw,
  Table2,
  Upload,
} from 'lucide-react';
import type { AppStage, PdfDocumentMeta } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import { loadPdfProxy, ThumbnailRenderQueue } from '../utils/pdfRenderer';
import {
  buildExcelBlobFromTables,
  extractTablesFromPdf,
  type ExtractedSheetTable,
} from '../utils/pdfToExcel';
import { generateTableSamplePdfBytes } from '../utils/samplePdf';
import { usePendingFiles } from '../context/PendingFileContext';
import { useUploadValidator } from '../hooks/useUploadValidator';
import { cn } from '../utils/cn';
import { HeroUpload } from '../components/HeroUpload';
import { PageThumbnail } from '../components/PageThumbnail';
import { ProcessingView } from '../components/ProcessingView';

export function PdfToExcelPage() {
  const { consumePendingFiles } = usePendingFiles();
  const {
    validateFiles,
    validatePageCount,
    validateBeforeProcess,
    recordSuccess,
  } = useUploadValidator('pdf-to-excel');
  const filePickerRef = useRef<HTMLInputElement>(null);
  const pdfProxyRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [stage, setStage] = useState<AppStage>('upload');
  const [docMeta, setDocMeta] = useState<PdfDocumentMeta | null>(null);
  const [renderQueue, setRenderQueue] = useState<ThumbnailRenderQueue | null>(
    null
  );
  const [tables, setTables] = useState<ExtractedSheetTable[]>([]);
  const [previewMode, setPreviewMode] = useState<'table' | 'original'>('table');
  const [mergeIntoOneSheet, setMergeIntoOneSheet] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [excelResult, setExcelResult] = useState<{
    name: string;
    blob: Blob;
    sheetCount: number;
  } | null>(null);

  const cleanupDoc = useCallback(() => {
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
    return () => cleanupDoc();
  }, [cleanupDoc]);

  const initializeFromBytes = useCallback(
    async (bytes: Uint8Array, fileName: string, fileSize: number) => {
      setErrorMessage(null);
      setIsLoading(true);
      try {
        const pdfDoc = await PDFDocument.load(bytes);
        const totalPages = pdfDoc.getPageCount();
        if (totalPages < 1) throw new Error('Tệp PDF không có trang nào.');
        if (!validatePageCount(totalPages)) return;

        const [proxy, extracted] = await Promise.all([
          loadPdfProxy(bytes),
          extractTablesFromPdf(bytes),
        ]);

        cleanupDoc();
        pdfProxyRef.current = proxy;
        setRenderQueue(new ThumbnailRenderQueue(proxy));

        const baseName = fileName.replace(/\.pdf$/i, '') || 'Bang_du_lieu';
        setDocMeta({ fileName, baseName, fileSize, totalPages, bytes });
        setTables(extracted);
        setPreviewMode('table');
        setExcelResult(null);
        setStage('workspace');
      } catch (err) {
        console.error('PDF to Excel load error:', err);
        setErrorMessage(
          'Không thể đọc tệp PDF này. Vui lòng kiểm tra định dạng hoặc mật khẩu.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [cleanupDoc, validatePageCount]
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      const isPdf =
        file.type === 'application/pdf' ||
        file.name.toLowerCase().endsWith('.pdf');
      if (!isPdf) {
        setErrorMessage('Vui lòng chọn tệp có định dạng .PDF hợp lệ.');
        return;
      }
      if (!validateFiles([file])) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      await initializeFromBytes(bytes, file.name, file.size);
    },
    [initializeFromBytes, validateFiles]
  );

  useEffect(() => {
    const pending = consumePendingFiles();
    if (pending.length > 0) handleFileSelected(pending[0]);
  }, [consumePendingFiles, handleFileSelected]);

  const handleLoadSample = useCallback(async () => {
    setErrorMessage(null);
    setIsGeneratingSample(true);
    try {
      const bytes = await generateTableSamplePdfBytes();
      await initializeFromBytes(
        bytes,
        'PDF_VIET_PRO_Bang_Du_Lieu_Mau.pdf',
        bytes.byteLength
      );
    } catch (err) {
      console.error('Sample PDF to Excel error:', err);
      setErrorMessage('Không thể tạo file PDF bảng biểu mẫu.');
    } finally {
      setIsGeneratingSample(false);
    }
  }, [initializeFromBytes]);

  const totalRows = useMemo(
    () => tables.reduce((acc, t) => acc + t.rows.length, 0),
    [tables]
  );
  const maxCols = useMemo(
    () => tables.reduce((m, t) => Math.max(m, t.colCount), 0),
    [tables]
  );

  const handleExportExcel = async () => {
    if (!docMeta) return;
    if (!validateBeforeProcess()) return;
    setStage('processing');
    setProgress(35);
    setStatusText('Đang tổng hợp dữ liệu thành bảng tính Excel...');
    await new Promise((r) => setTimeout(r, 150));

    try {
      const blob = buildExcelBlobFromTables(tables, { mergeIntoOneSheet });
      setProgress(100);
      setStatusText('Xuất tệp .XLSX thành công!');
      await new Promise((r) => setTimeout(r, 180));

      setExcelResult({
        name: `${docMeta.baseName}.xlsx`,
        blob,
        sheetCount: mergeIntoOneSheet ? 1 : tables.length,
      });
      recordSuccess(docMeta.fileName, docMeta.fileSize);
      setStage('done');
    } catch (err) {
      console.error('Build Excel error:', err);
      setErrorMessage('Đã xảy ra lỗi khi xuất tệp Excel (.xlsx).');
      setStage('workspace');
    }
  };

  const handleReset = () => {
    cleanupDoc();
    setDocMeta(null);
    setTables([]);
    setExcelResult(null);
    setErrorMessage(null);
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
          const f = e.target.files?.[0];
          if (f) handleFileSelected(f);
          e.target.value = '';
        }}
      />

      <AnimatePresence mode="wait">
        {stage === 'upload' && (
          <motion.div
            key="p2x-upload"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <HeroUpload
              onFileSelected={handleFileSelected}
              onLoadSample={handleLoadSample}
              isLoading={isLoading}
              isGeneratingSample={isGeneratingSample}
              errorMessage={errorMessage}
              eyebrow="Phân tích tọa độ X/Y • Xuất bảng tính .XLSX thật"
              titlePrefix="Chuyển PDF sang"
              titleAccent="Excel (.XLSX)"
              subtitle="Tự động nhận diện hàng và cột từ bảng biểu trong PDF, xem trước dạng bảng tính ngay trên web và tải xuống file Excel chuẩn chỉnh."
              ctaLabel="Chọn tệp PDF"
              sampleLabel="Dùng thử với file PDF bảng biểu mẫu (2 trang)"
            />
          </motion.div>
        )}

        {stage === 'workspace' && docMeta && renderQueue && (
          <motion.div
            key="p2x-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            <div className="flex w-full flex-col bg-slate-50/70 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <FileSpreadsheet className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {docMeta.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {docMeta.totalPages} trang • {totalRows} hàng dữ liệu
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => setPreviewMode('table')}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold',
                        previewMode === 'table'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      <Table2 className="h-3.5 w-3.5" />
                      <span>Bảng tính trích xuất</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode('original')}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold',
                        previewMode === 'original'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Trang PDF gốc</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => filePickerRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-rose-200 hover:text-[#E5322D]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Đổi file khác</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-5 p-4 sm:p-6">
                {previewMode === 'table' ? (
                  <div className="space-y-5">
                    {totalRows === 0 && (
                      <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                        <span>
                          Không phát hiện dữ liệu văn bản có thể chọn trong tệp
                          PDF (có thể là ảnh scan).
                        </span>
                      </div>
                    )}

                    {tables.map((tbl) => (
                      <div
                        key={tbl.sheetName}
                        className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs sm:p-5"
                      >
                        <div className="mb-3 flex items-center justify-between">
                          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                            Sheet: {tbl.sheetName}
                          </span>
                          <span className="text-xs text-slate-400">
                            {tbl.rows.length} hàng × {tbl.colCount} cột
                          </span>
                        </div>

                        {tbl.rows.length === 0 ? (
                          <p className="text-xs italic text-slate-400">
                            (Không có dữ liệu bảng trích xuất được ở trang này)
                          </p>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left text-xs">
                              <tbody>
                                {tbl.rows.map((row, rIdx) => (
                                  <tr
                                    key={rIdx}
                                    className={
                                      rIdx === 0
                                        ? 'bg-emerald-50 font-bold text-emerald-900'
                                        : rIdx % 2 === 1
                                          ? 'bg-white'
                                          : 'bg-slate-50/70'
                                    }
                                  >
                                    {row.map((cell, cIdx) => (
                                      <td
                                        key={cIdx}
                                        className="border border-slate-200 px-3 py-2"
                                      >
                                        {cell}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                    {Array.from(
                      { length: docMeta.totalPages },
                      (_, i) => i + 1
                    ).map((pageNumber) => (
                      <PageThumbnail
                        key={`p2x-orig-${pageNumber}`}
                        pageNumber={pageNumber}
                        renderQueue={renderQueue}
                        rotation={0}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <FileSpreadsheet className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Cấu hình xuất Excel
                    </h2>
                    <p className="text-xs text-slate-500">
                      Xuất tệp .XLSX tương thích Excel &amp; Google Sheets
                    </p>
                  </div>
                </div>
              </div>

              <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto p-5">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Trang
                    </p>
                    <p className="mt-1 text-lg font-extrabold text-slate-900">
                      {docMeta.totalPages}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Số hàng
                    </p>
                    <p className="mt-1 text-lg font-extrabold text-slate-900">
                      {totalRows}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Số cột
                    </p>
                    <p className="mt-1 text-lg font-extrabold text-emerald-600">
                      {maxCols}
                    </p>
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 hover:border-slate-300">
                  <input
                    type="checkbox"
                    checked={mergeIntoOneSheet}
                    onChange={(e) => setMergeIntoOneSheet(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#E5322D]"
                  />
                  <span className="text-xs leading-relaxed font-medium text-slate-700">
                    Gộp bảng của tất cả các trang vào chung 1 Sheet duy nhất
                  </span>
                </label>
              </div>

              <div className="border-t border-slate-200/80 bg-white p-4">
                <motion.button
                  type="button"
                  whileHover={{ y: -1, scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={handleExportExcel}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-white shadow-[0_12px_28px_-8px_rgba(229,50,45,0.55)] hover:bg-[#d32823]"
                >
                  <span className="flex items-center gap-2 text-base font-bold">
                    <span>Xuất file Excel (.xlsx)</span>
                    <ArrowRight className="h-4 w-4" />
                  </span>
                  <span className="rounded-xl bg-white/20 px-2.5 py-1 text-xs font-bold">
                    {mergeIntoOneSheet ? '1 Sheet' : `${tables.length} Sheet`}
                  </span>
                </motion.button>
              </div>
            </aside>
          </motion.div>
        )}

        {stage === 'processing' && docMeta && (
          <motion.div
            key="p2x-processing"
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

        {stage === 'done' && excelResult && (
          <motion.div
            key="p2x-done"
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
                Chuyển PDF sang Excel thành công!
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Đã tạo bảng tính gồm{' '}
                <strong>{excelResult.sheetCount} sheet</strong> ({totalRows} hàng)
                • <strong>{formatBytes(excelResult.blob.size)}</strong>
              </p>

              <div className="mt-6 flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-left">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {excelResult.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    Tương thích Microsoft Excel &amp; Google Sheets
                  </p>
                </div>
              </div>

              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => saveAs(excelResult.blob, excelResult.name)}
                className="mt-6 inline-flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(229,50,45,0.5)] hover:bg-[#d32823]"
              >
                <Download className="h-5 w-5" />
                <span>Tải xuống {excelResult.name}</span>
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
                  <span>Chuyển tệp PDF khác</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
