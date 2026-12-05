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
  FileText,
  FileType2,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type { AppStage, PdfDocumentMeta } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import { loadPdfProxy, ThumbnailRenderQueue } from '../utils/pdfRenderer';
import {
  buildDocxFromExtractedPages,
  extractPdfTextByPages,
  type ExtractedPageText,
} from '../utils/pdfToWord';
import { generateTextSamplePdfBytes } from '../utils/samplePdf';
import { usePendingFiles } from '../context/PendingFileContext';
import { useUploadValidator } from '../hooks/useUploadValidator';
import { cn } from '../utils/cn';
import { HeroUpload } from '../components/HeroUpload';
import { PageThumbnail } from '../components/PageThumbnail';
import { ProcessingView } from '../components/ProcessingView';

export function PdfToWordPage() {
  const { consumePendingFiles } = usePendingFiles();
  const {
    validateFiles,
    validatePageCount,
    validateBeforeProcess,
    recordSuccess,
  } = useUploadValidator('pdf-to-word');
  const filePickerRef = useRef<HTMLInputElement>(null);
  const pdfProxyRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [stage, setStage] = useState<AppStage>('upload');
  const [docMeta, setDocMeta] = useState<PdfDocumentMeta | null>(null);
  const [renderQueue, setRenderQueue] = useState<ThumbnailRenderQueue | null>(
    null
  );
  const [extractedPages, setExtractedPages] = useState<ExtractedPageText[]>([]);
  const [previewMode, setPreviewMode] = useState<'text' | 'original'>('text');

  const [includePageBreaks, setIncludePageBreaks] = useState(true);
  const [includePageHeaders, setIncludePageHeaders] = useState(true);

  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [docxResult, setDocxResult] = useState<{
    name: string;
    blob: Blob;
    wordCount: number;
    pageCount: number;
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
        if (totalPages < 1) {
          throw new Error('Tệp PDF không có trang nào.');
        }
        if (!validatePageCount(totalPages)) {
          return;
        }

        const [proxy, pagesText] = await Promise.all([
          loadPdfProxy(bytes),
          extractPdfTextByPages(bytes),
        ]);

        cleanupDoc();
        pdfProxyRef.current = proxy;
        setRenderQueue(new ThumbnailRenderQueue(proxy));

        const baseName = fileName.replace(/\.pdf$/i, '') || 'Tai_lieu';
        setDocMeta({ fileName, baseName, fileSize, totalPages, bytes });
        setExtractedPages(pagesText);
        setPreviewMode('text');
        setDocxResult(null);
        setStage('workspace');
      } catch (err) {
        console.error('PDF to Word load error:', err);
        setErrorMessage(
          'Không thể đọc tệp PDF này. Vui lòng kiểm tra định dạng hoặc mật khẩu tệp.'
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
    if (pending.length > 0) {
      handleFileSelected(pending[0]);
    }
  }, [consumePendingFiles, handleFileSelected]);

  const handleLoadSample = useCallback(async () => {
    setErrorMessage(null);
    setIsGeneratingSample(true);
    try {
      const bytes = await generateTextSamplePdfBytes();
      await initializeFromBytes(
        bytes,
        'PDF_VIET_PRO_Van_Ban_Mau_3_Trang.pdf',
        bytes.byteLength
      );
    } catch (err) {
      console.error('Sample PDF to Word error:', err);
      setErrorMessage('Không thể tạo file PDF văn bản mẫu.');
    } finally {
      setIsGeneratingSample(false);
    }
  }, [initializeFromBytes]);

  const totalParagraphs = useMemo(
    () => extractedPages.reduce((acc, p) => acc + p.paragraphs.length, 0),
    [extractedPages]
  );
  const totalWords = useMemo(
    () => extractedPages.reduce((acc, p) => acc + p.wordCount, 0),
    [extractedPages]
  );

  const handleExportDocx = async () => {
    if (!docMeta) return;
    if (!validateBeforeProcess()) return;
    setStage('processing');
    setProgress(25);
    setStatusText('Đang tái cấu trúc các đoạn văn bản...');
    try {
      const blob = await buildDocxFromExtractedPages(extractedPages, {
        title: docMeta.baseName,
        includePageBreaks,
        includePageHeaders,
      });
      setProgress(100);
      setStatusText('Xuất tệp Word (.docx) hoàn tất!');
      await new Promise((r) => setTimeout(r, 200));

      setDocxResult({
        name: `${docMeta.baseName}.docx`,
        blob,
        wordCount: totalWords,
        pageCount: docMeta.totalPages,
      });
      recordSuccess(docMeta.fileName, docMeta.fileSize);
      setStage('done');
    } catch (err) {
      console.error('Build DOCX error:', err);
      setErrorMessage('Đã xảy ra lỗi khi tạo tệp Word (.docx).');
      setStage('workspace');
    }
  };

  const handleReset = () => {
    cleanupDoc();
    setDocMeta(null);
    setExtractedPages([]);
    setDocxResult(null);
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
            key="p2w-upload"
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
              eyebrow="Trích xuất văn bản chuẩn cấu trúc • Xuất file .DOCX thật"
              titlePrefix="Chuyển PDF sang"
              titleAccent="Word (.DOCX)"
              subtitle="Trích xuất văn bản từ tệp PDF theo từng trang và đoạn văn rõ ràng, tạo tệp Microsoft Word (.docx) chỉnh sửa được ngay trên trình duyệt."
              ctaLabel="Chọn tệp PDF"
              sampleLabel="Dùng thử với file PDF văn bản mẫu (3 trang)"
            />
          </motion.div>
        )}

        {stage === 'workspace' && docMeta && renderQueue && (
          <motion.div
            key="p2w-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            {/* Left 70%: Extracted Text Document Preview or Original PDF */}
            <div className="flex w-full flex-col bg-slate-50/70 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                    <FileType2 className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {docMeta.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {docMeta.totalPages} trang • {totalWords} từ trích xuất
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => setPreviewMode('text')}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                        previewMode === 'text'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>Văn bản trích xuất</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode('original')}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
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

              <div className="flex-1 p-4 sm:p-6">
                {previewMode === 'text' ? (
                  <div className="mx-auto max-w-3xl space-y-5">
                    {totalWords === 0 && (
                      <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                        <AlertTriangle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-600" />
                        <div>
                          <p className="font-bold">
                            Không tìm thấy lớp văn bản chọn được trong tệp PDF
                          </p>
                          <p className="mt-0.5">
                            Tệp này có thể được tạo từ ảnh scan hoặc đồ họa. File
                            Word xuất ra sẽ giữ ghi chú theo từng trang.
                          </p>
                        </div>
                      </div>
                    )}

                    {extractedPages.map((page) => (
                      <div
                        key={`ext-p-${page.pageNumber}`}
                        className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs sm:p-8"
                      >
                        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                            Trang {page.pageNumber}
                          </span>
                          <span className="text-xs text-slate-400">
                            {page.paragraphs.length} đoạn • {page.wordCount} từ
                          </span>
                        </div>

                        {page.paragraphs.length === 0 ? (
                          <p className="text-sm italic text-slate-400">
                            (Không phát hiện văn bản có thể trích xuất ở trang này)
                          </p>
                        ) : (
                          <div className="space-y-3 text-sm leading-relaxed text-slate-700">
                            {page.paragraphs.map((para, pIdx) => (
                              <p key={`p-${page.pageNumber}-${pIdx}`}>{para}</p>
                            ))}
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
                        key={`p2w-orig-${pageNumber}`}
                        pageNumber={pageNumber}
                        renderQueue={renderQueue}
                        rotation={0}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right 30% Export Settings Sidebar */}
            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    <FileType2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Cấu hình xuất Word
                    </h2>
                    <p className="text-xs text-slate-500">
                      Tạo tệp .DOCX chỉnh sửa trên Word &amp; Google Docs
                    </p>
                  </div>
                </div>
              </div>

              <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto p-5">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Số trang
                    </p>
                    <p className="mt-1 text-lg font-extrabold text-slate-900">
                      {docMeta.totalPages}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Đoạn văn
                    </p>
                    <p className="mt-1 text-lg font-extrabold text-slate-900">
                      {totalParagraphs}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Tổng từ
                    </p>
                    <p className="mt-1 text-lg font-extrabold text-blue-600">
                      {totalWords}
                    </p>
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 hover:border-slate-300">
                  <input
                    type="checkbox"
                    checked={includePageHeaders}
                    onChange={(e) => setIncludePageHeaders(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#E5322D]"
                  />
                  <span className="text-xs leading-relaxed font-medium text-slate-700">
                    Thêm tiêu đề phân tách theo số trang (Trang 1, Trang 2...)
                  </span>
                </label>

                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 hover:border-slate-300">
                  <input
                    type="checkbox"
                    checked={includePageBreaks}
                    onChange={(e) => setIncludePageBreaks(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#E5322D]"
                  />
                  <span className="text-xs leading-relaxed font-medium text-slate-700">
                    Giữ ngắt trang (Page Break) giữa các trang PDF gốc
                  </span>
                </label>
              </div>

              <div className="border-t border-slate-200/80 bg-white p-4">
                <motion.button
                  type="button"
                  whileHover={{ y: -1, scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={handleExportDocx}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-white shadow-[0_12px_28px_-8px_rgba(229,50,45,0.55)] hover:bg-[#d32823]"
                >
                  <span className="flex items-center gap-2 text-base font-bold">
                    <span>Xuất file Word (.docx)</span>
                    <ArrowRight className="h-4 w-4" />
                  </span>
                  <span className="rounded-xl bg-white/20 px-2.5 py-1 text-xs font-bold">
                    DOCX
                  </span>
                </motion.button>
              </div>
            </aside>
          </motion.div>
        )}

        {stage === 'processing' && docMeta && (
          <motion.div
            key="p2w-processing"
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

        {stage === 'done' && docxResult && (
          <motion.div
            key="p2w-done"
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
                Chuyển PDF sang Word thành công!
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Đã xuất tệp Word gồm <strong>{docxResult.pageCount} trang</strong>{' '}
                ({docxResult.wordCount} từ) •{' '}
                <strong>{formatBytes(docxResult.blob.size)}</strong>
              </p>

              <div className="mt-6 flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-left">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <FileType2 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {docxResult.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    Tương thích Microsoft Word &amp; Google Docs
                  </p>
                </div>
              </div>

              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => saveAs(docxResult.blob, docxResult.name)}
                className="mt-6 inline-flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#E5322D] px-8 py-4 text-base font-bold text-white shadow-[0_14px_30px_-8px_rgba(229,50,45,0.5)] hover:bg-[#d32823]"
              >
                <Download className="h-5 w-5" />
                <span>Tải xuống {docxResult.name}</span>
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
