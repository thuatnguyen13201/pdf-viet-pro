import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PDFDocument } from 'pdf-lib';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  Lock,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { AppStage, PdfDocumentMeta } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import { loadPdfProxy, ThumbnailRenderQueue } from '../utils/pdfRenderer';
import { triggerBytesDownload } from '../utils/pdfMerger';
import {
  evaluatePasswordStrength,
  protectPdfWithPassword,
  type ProtectPdfResult,
} from '../utils/pdfProtector';
import { generateSamplePdfBytes } from '../utils/samplePdf';
import { usePendingFiles } from '../context/PendingFileContext';
import { useUploadValidator } from '../hooks/useUploadValidator';
import { cn } from '../utils/cn';
import { HeroUpload } from '../components/HeroUpload';
import { PageThumbnail } from '../components/PageThumbnail';
import { ProcessingView } from '../components/ProcessingView';

export function ProtectPdfPage() {
  const { consumePendingFiles } = usePendingFiles();
  const {
    validateFiles,
    validatePageCount,
    validateBeforeProcess,
    recordSuccess,
  } = useUploadValidator('protect-pdf');
  const filePickerRef = useRef<HTMLInputElement>(null);
  const pdfProxyRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [stage, setStage] = useState<AppStage>('upload');
  const [docMeta, setDocMeta] = useState<PdfDocumentMeta | null>(null);
  const [renderQueue, setRenderQueue] = useState<ThumbnailRenderQueue | null>(
    null
  );

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [allowPrint, setAllowPrint] = useState(true);
  const [allowCopy, setAllowCopy] = useState(false);
  const [allowModify, setAllowModify] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [result, setResult] = useState<ProtectPdfResult | null>(null);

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

        const proxy = await loadPdfProxy(bytes);
        cleanupDoc();
        pdfProxyRef.current = proxy;
        setRenderQueue(new ThumbnailRenderQueue(proxy));

        const baseName = fileName.replace(/\.pdf$/i, '') || 'Tai_lieu';
        setDocMeta({ fileName, baseName, fileSize, totalPages, bytes });
        setPassword('');
        setConfirmPassword('');
        setResult(null);
        setStage('workspace');
      } catch (err) {
        console.error('Protect load error:', err);
        setErrorMessage(
          'Không thể đọc tệp PDF này. Vui lòng kiểm tra định dạng hoặc mật khẩu hiện tại.'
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
      const bytes = await generateSamplePdfBytes();
      await initializeFromBytes(
        bytes,
        'PDF_VIET_PRO_Mau_6_Trang.pdf',
        bytes.byteLength
      );
    } catch (err) {
      console.error('Sample protect error:', err);
      setErrorMessage('Không thể tạo file PDF mẫu.');
    } finally {
      setIsGeneratingSample(false);
    }
  }, [initializeFromBytes]);

  const strength = useMemo(
    () => evaluatePasswordStrength(password),
    [password]
  );

  const validationError = useMemo(() => {
    if (!password) return 'Vui lòng nhập mật khẩu bảo vệ tệp PDF.';
    if (password.length < 4) return 'Mật khẩu cần tối thiểu 4 ký tự.';
    if (password !== confirmPassword)
      return 'Mật khẩu xác nhận chưa trùng khớp.';
    return null;
  }, [password, confirmPassword]);

  const handleProtect = async () => {
    if (!docMeta || validationError) return;
    if (!validateBeforeProcess()) return;
    setStage('processing');
    setProgress(5);
    setStatusText('Đang chuẩn bị mã hóa tài liệu PDF...');
    try {
      const res = await protectPdfWithPassword(
        docMeta.bytes,
        docMeta.baseName,
        password,
        { allowPrint, allowCopy, allowModify },
        (pct, text) => {
          setProgress(pct);
          setStatusText(text);
        }
      );
      setResult(res);
      recordSuccess(docMeta.fileName, docMeta.fileSize);
      setStage('done');
    } catch (err) {
      console.error('Protect PDF error:', err);
      setErrorMessage('Đã xảy ra lỗi khi mã hóa tệp PDF.');
      setStage('workspace');
    }
  };

  const handleReset = () => {
    cleanupDoc();
    setDocMeta(null);
    setPassword('');
    setConfirmPassword('');
    setResult(null);
    setErrorMessage(null);
    setStage('upload');
  };

  const allPages = useMemo(
    () =>
      docMeta
        ? Array.from({ length: docMeta.totalPages }, (_, i) => i + 1)
        : [],
    [docMeta]
  );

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
            key="prot-upload"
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
              eyebrow="Mã hóa trực tiếp trên trình duyệt • Thiết lập quyền hạn"
              titlePrefix="Bảo vệ PDF bằng"
              titleAccent="mật khẩu"
              subtitle="Khóa tài liệu PDF quan trọng bằng mật khẩu mở tệp và kiểm soát quyền in ấn, sao chép nội dung ngay trên trình duyệt của bạn."
              ctaLabel="Chọn tệp PDF cần khóa"
              sampleLabel="Dùng thử với file PDF mẫu (6 trang)"
            />
          </motion.div>
        )}

        {stage === 'workspace' && docMeta && renderQueue && (
          <motion.div
            key="prot-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            {/* Left 70%: Document Preview & Security Mechanism Note */}
            <div className="flex w-full flex-col bg-slate-50/70 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                    <Lock className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {docMeta.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {docMeta.totalPages} trang • {formatBytes(docMeta.fileSize)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => filePickerRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-rose-200 hover:text-[#E5322D]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Đổi file PDF khác</span>
                </button>
              </div>

              <div className="flex-1 space-y-5 p-4 sm:p-6">
                {/* Security Explanation Card */}
                <div className="flex items-start gap-3.5 rounded-2xl border border-teal-200/80 bg-teal-50/60 p-4 text-xs leading-relaxed text-teal-900">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-600" />
                  <div>
                    <p className="font-bold text-teal-950">
                      Cơ chế bảo vệ cục bộ trên PDF VIỆT PRO
                    </p>
                    <p className="mt-1 text-teal-800">
                      Mật khẩu và tệp PDF của bạn không bao giờ được gửi qua mạng.
                      Trình duyệt trực tiếp mã hóa từng trang bằng chuẩn mật khẩu
                      mở tệp (User Password) và khóa quyền truy cập (Owner
                      Permissions) trước khi xuất file tải về.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                  {allPages.map((pageNumber) => (
                    <PageThumbnail
                      key={`prot-${pageNumber}`}
                      pageNumber={pageNumber}
                      renderQueue={renderQueue}
                      rotation={0}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Right 30%: Password & Permissions Sidebar */}
            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                    <Lock className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Thiết lập mật khẩu &amp; Quyền
                    </h2>
                    <p className="text-xs text-slate-500">
                      Bắt buộc nhập mật khẩu mỗi khi mở tệp
                    </p>
                  </div>
                </div>
              </div>

              <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
                {/* Password Input */}
                <div>
                  <label
                    htmlFor="pdf-password-input"
                    className="mb-1.5 block text-xs font-bold text-slate-700"
                  >
                    Mật khẩu mở tệp PDF
                  </label>
                  <div className="relative">
                    <input
                      id="pdf-password-input"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Nhập mật khẩu bảo vệ..."
                      className="w-full rounded-xl border border-slate-200 py-2.5 pr-10 pl-3.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#E5322D] focus:ring-2 focus:ring-rose-500/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-lg p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  {/* Strength Meter */}
                  <div className="mt-2.5">
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-500">
                        Độ mạnh mật khẩu:
                      </span>
                      <span
                        className={cn(
                          'font-extrabold',
                          strength.score === 1 && 'text-[#E5322D]',
                          strength.score === 2 && 'text-amber-600',
                          strength.score === 3 && 'text-emerald-600',
                          strength.score === 0 && 'text-slate-400'
                        )}
                      >
                        {strength.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[1, 2, 3].map((step) => (
                        <div
                          key={step}
                          className={cn(
                            'h-1.5 rounded-full transition-colors',
                            strength.score >= step
                              ? strength.score === 1
                                ? 'bg-[#E5322D]'
                                : strength.score === 2
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                              : 'bg-slate-200'
                          )}
                        />
                      ))}
                    </div>

                    <ul className="mt-2.5 space-y-1 text-[11px] text-slate-500">
                      <li className="flex items-center gap-1.5">
                        <Check
                          className={cn(
                            'h-3 w-3',
                            strength.checks.minLength
                              ? 'text-emerald-600'
                              : 'text-slate-300'
                          )}
                        />
                        <span>Tối thiểu 8 ký tự</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <Check
                          className={cn(
                            'h-3 w-3',
                            strength.checks.hasCase
                              ? 'text-emerald-600'
                              : 'text-slate-300'
                          )}
                        />
                        <span>Kết hợp chữ hoa và chữ thường</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <Check
                          className={cn(
                            'h-3 w-3',
                            strength.checks.hasNumber || strength.checks.hasSymbol
                              ? 'text-emerald-600'
                              : 'text-slate-300'
                          )}
                        />
                        <span>Có chứa chữ số hoặc ký tự đặc biệt</span>
                      </li>
                    </ul>
                  </div>
                </div>

                {/* Confirm Password */}
                <div>
                  <label
                    htmlFor="pdf-confirm-password-input"
                    className="mb-1.5 block text-xs font-bold text-slate-700"
                  >
                    Xác nhận lại mật khẩu
                  </label>
                  <div className="relative">
                    <input
                      id="pdf-confirm-password-input"
                      type={showConfirm ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu..."
                      className="w-full rounded-xl border border-slate-200 py-2.5 pr-10 pl-3.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#E5322D] focus:ring-2 focus:ring-rose-500/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((s) => !s)}
                      aria-label={
                        showConfirm
                          ? 'Ẩn mật khẩu xác nhận'
                          : 'Hiện mật khẩu xác nhận'
                      }
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-lg p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showConfirm ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Permissions */}
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Quyền hạn người nhận
                  </p>

                  <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <input
                      type="checkbox"
                      checked={allowPrint}
                      onChange={(e) => setAllowPrint(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-[#E5322D]"
                    />
                    <span className="text-xs font-medium text-slate-700">
                      Cho phép in ấn tài liệu (Print)
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <input
                      type="checkbox"
                      checked={allowCopy}
                      onChange={(e) => setAllowCopy(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-[#E5322D]"
                    />
                    <span className="text-xs font-medium text-slate-700">
                      Cho phép sao chép nội dung (Copy)
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <input
                      type="checkbox"
                      checked={allowModify}
                      onChange={(e) => setAllowModify(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-[#E5322D]"
                    />
                    <span className="text-xs font-medium text-slate-700">
                      Cho phép chỉnh sửa &amp; ghi chú (Modify)
                    </span>
                  </label>
                </div>
              </div>

              <div className="border-t border-slate-200/80 bg-white p-4">
                {validationError && (
                  <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5322D]" />
                    <span>{validationError}</span>
                  </div>
                )}

                <motion.button
                  type="button"
                  disabled={Boolean(validationError)}
                  whileHover={!validationError ? { y: -1, scale: 1.01 } : undefined}
                  whileTap={!validationError ? { scale: 0.99 } : undefined}
                  onClick={handleProtect}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-white shadow-[0_12px_28px_-8px_rgba(229,50,45,0.55)] hover:bg-[#d32823] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
                >
                  <span className="flex items-center gap-2 text-base font-bold">
                    <Lock className="h-4.5 w-4.5" />
                    <span>Bảo vệ &amp; Mã hóa PDF</span>
                    <ArrowRight className="h-4 w-4" />
                  </span>
                  <span className="rounded-xl bg-white/20 px-2.5 py-1 text-xs font-bold">
                    {docMeta.totalPages} trang
                  </span>
                </motion.button>
              </div>
            </aside>
          </motion.div>
        )}

        {stage === 'processing' && docMeta && (
          <motion.div
            key="prot-processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProcessingView
              progress={progress}
              statusText={statusText}
              fileName={docMeta.fileName}
              title="PDF VIỆT PRO đang mã hóa tài liệu PDF..."
            />
          </motion.div>
        )}

        {stage === 'done' && result && (
          <motion.div
            key="prot-done"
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
                Bảo vệ tệp PDF thành công!
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Tệp đã được khóa bằng mật khẩu • {result.pageCount} trang •{' '}
                <strong>{formatBytes(result.size)}</strong>
              </p>

              <div className="mt-6 flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-left">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {result.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    Quyền in: {allowPrint ? 'Có' : 'Chặn'} • Sao chép:{' '}
                    {allowCopy ? 'Có' : 'Chặn'} • Chỉnh sửa:{' '}
                    {allowModify ? 'Có' : 'Chặn'}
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
                  onClick={handleReset}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 sm:w-auto"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Khóa tệp PDF khác</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
