import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { saveAs } from 'file-saver';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Code2,
  Download,
  FileCode2,
  FileText,
  FileUp,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { formatBytes } from '../utils/pageParser';
import {
  exportRawHtmlToPdfBlob,
  SAMPLE_INVOICE_HTML,
} from '../utils/htmlToPdf';
import { cn } from '../utils/cn';
import { useUploadValidator } from '../hooks/useUploadValidator';
import { ProcessingView } from '../components/ProcessingView';

export function HtmlToPdfPage() {
  const { validateFiles, validateBeforeProcess, recordSuccess } =
    useUploadValidator('html-to-pdf');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<'editor' | 'processing' | 'done'>('editor');
  const [inputTab, setInputTab] = useState<'paste' | 'upload'>('paste');
  const [htmlCode, setHtmlCode] = useState<string>(SAMPLE_INVOICE_HTML);
  const [uploadedFileName, setUploadedFileName] = useState<string>(
    'Hoa_don_HTML_PDF_VIET_PRO'
  );

  const [pageSize, setPageSize] = useState<'a4' | 'letter'>('a4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(
    'portrait'
  );
  const [marginMm, setMarginMm] = useState<number>(12);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [pdfResult, setPdfResult] = useState<{
    name: string;
    blob: Blob;
  } | null>(null);

  const handleUploadHtmlFile = async (file: File) => {
    if (!/\.(html?|htm)$/i.test(file.name)) {
      setErrorMessage('Vui lòng chọn tệp định dạng .HTML hoặc .HTM.');
      return;
    }
    if (!validateFiles([file])) return;
    setErrorMessage(null);
    const text = await file.text();
    setHtmlCode(text);
    setUploadedFileName(file.name.replace(/\.(html?|htm)$/i, '') || 'Trang_web');
    setInputTab('paste');
  };

  const handleConvert = async () => {
    if (!htmlCode.trim()) {
      setErrorMessage('Vui lòng nhập hoặc tải lên mã nguồn HTML để chuyển đổi.');
      return;
    }
    if (!validateBeforeProcess()) return;
    setErrorMessage(null);
    setStep('processing');
    setProgress(10);
    setStatusText('Đang chuẩn bị chuyển đổi HTML sang PDF...');

    try {
      const blob = await exportRawHtmlToPdfBlob(
        htmlCode,
        { pageSize, orientation, marginMm },
        (pct, text) => {
          setProgress(pct);
          setStatusText(text);
        }
      );
      setPdfResult({
        name: `${uploadedFileName}.pdf`,
        blob,
      });
      recordSuccess(`${uploadedFileName}.html`, blob.size);
      setStep('done');
    } catch (err) {
      console.error('HTML to PDF error:', err);
      setErrorMessage('Đã xảy ra lỗi khi chuyển đổi HTML sang PDF.');
      setStep('editor');
    }
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".html,.htm,text/html"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadHtmlFile(f);
          e.target.value = '';
        }}
      />

      <AnimatePresence mode="wait">
        {step === 'editor' && (
          <motion.div
            key="html-editor"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            {/* Left 70%: Code Editor / Upload + Live Preview */}
            <div className="flex w-full flex-col bg-slate-50/70 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <FileCode2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h1 className="text-sm font-extrabold text-slate-900">
                      Chuyển HTML sang PDF
                    </h1>
                    <p className="text-xs text-slate-500">
                      Dán mã HTML/CSS hoặc tải tệp .html và xem trước trực tiếp
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => setInputTab('paste')}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold',
                        inputTab === 'paste'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      <span>Dán mã nguồn HTML / CSS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInputTab('upload')}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold',
                        inputTab === 'upload'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      <FileUp className="h-3.5 w-3.5" />
                      <span>Tải lên tệp .html</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setHtmlCode(SAMPLE_INVOICE_HTML);
                      setUploadedFileName('Hoa_don_HTML_PDF_VIET_PRO');
                      setInputTab('paste');
                      setErrorMessage(null);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Nạp mẫu Hóa đơn HTML</span>
                  </button>
                </div>
              </div>

              <div className="grid flex-1 grid-cols-1 gap-4 p-4 sm:p-6 xl:grid-cols-2">
                {/* Left pane: Editor or File Drop */}
                <div className="flex flex-col rounded-2xl border border-slate-200/90 bg-white shadow-xs">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
                    <span className="text-xs font-bold text-slate-700">
                      {inputTab === 'paste'
                        ? 'Mã nguồn HTML / CSS'
                        : 'Tải lên tệp .HTML'}
                    </span>
                    {inputTab === 'paste' && (
                      <button
                        type="button"
                        onClick={() => setHtmlCode('')}
                        className="cursor-pointer text-[11px] font-semibold text-slate-400 hover:text-[#E5322D]"
                      >
                        Xóa trắng
                      </button>
                    )}
                  </div>

                  {inputTab === 'paste' ? (
                    <textarea
                      value={htmlCode}
                      onChange={(e) => setHtmlCode(e.target.value)}
                      spellCheck={false}
                      placeholder="Dán mã nguồn HTML / CSS của bạn tại đây..."
                      className="custom-scrollbar min-h-[420px] flex-1 resize-none rounded-b-2xl bg-slate-950 p-4 font-mono text-xs leading-relaxed text-emerald-300 outline-none"
                    />
                  ) : (
                    <div className="flex min-h-[420px] flex-1 flex-col items-center justify-center p-8 text-center">
                      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
                        <FileUp className="h-6 w-6" />
                      </div>
                      <p className="text-sm font-bold text-slate-900">
                        Chọn tệp HTML từ máy tính
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Hỗ trợ định dạng .HTML hoặc .HTM
                      </p>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="mt-4 cursor-pointer rounded-xl bg-[#E5322D] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#d32823]"
                      >
                        Chọn tệp .html
                      </button>
                    </div>
                  )}
                </div>

                {/* Right pane: Live Preview */}
                <div className="flex flex-col rounded-2xl border border-slate-200/90 bg-white shadow-xs">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
                    <span className="text-xs font-bold text-slate-700">
                      Xem trước trực tiếp (Live Preview)
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      Tự động cập nhật
                    </span>
                  </div>
                  <iframe
                    title="Xem trước HTML"
                    sandbox="allow-same-origin"
                    srcDoc={htmlCode}
                    className="min-h-[420px] w-full flex-1 rounded-b-2xl bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Right 30% Settings Sidebar */}
            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-5">
                <h2 className="text-base font-extrabold text-slate-900">
                  Tùy chỉnh trang PDF
                </h2>
                <p className="text-xs text-slate-500">
                  Giữ nguyên định dạng CSS &amp; bảng biểu từ HTML
                </p>
              </div>

              <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    Tên tệp PDF đầu ra
                  </label>
                  <input
                    type="text"
                    value={uploadedFileName}
                    onChange={(e) => setUploadedFileName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-[#E5322D]"
                  />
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
                    Lề trang
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { mm: 0, label: 'Không lề' },
                      { mm: 12, label: 'Chuẩn (12mm)' },
                      { mm: 22, label: 'Rộng (22mm)' },
                    ].map((opt) => (
                      <button
                        key={opt.mm}
                        type="button"
                        onClick={() => setMarginMm(opt.mm)}
                        className={cn(
                          'cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition-all',
                          marginMm === opt.mm
                            ? 'border-[#E5322D] bg-rose-50 text-[#E5322D]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {errorMessage && (
                  <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                    {errorMessage}
                  </p>
                )}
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
                    {pageSize.toUpperCase()}
                  </span>
                </motion.button>
              </div>
            </aside>
          </motion.div>
        )}

        {step === 'processing' && (
          <motion.div
            key="html-processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProcessingView
              progress={progress}
              statusText={statusText}
              fileName={`${uploadedFileName}.html`}
            />
          </motion.div>
        )}

        {step === 'done' && pdfResult && (
          <motion.div
            key="html-done"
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
                Chuyển HTML sang PDF thành công!
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Dung lượng tệp PDF: <strong>{formatBytes(pdfResult.blob.size)}</strong>
              </p>

              <div className="mt-6 flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-left">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {pdfResult.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    Khổ {pageSize.toUpperCase()} •{' '}
                    {orientation === 'portrait' ? 'Dọc' : 'Ngang'}
                  </p>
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
                  onClick={() => setStep('editor')}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Quay lại chỉnh sửa mã HTML</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHtmlCode(SAMPLE_INVOICE_HTML);
                    setPdfResult(null);
                    setStep('editor');
                  }}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 sm:w-auto"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Tạo mới</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
