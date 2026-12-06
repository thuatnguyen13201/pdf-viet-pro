import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PDFDocument } from 'pdf-lib';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CopyCheck,
  Download,
  FileText,
  PenTool,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AppStage, PdfDocumentMeta } from '../types/pdf';
import { formatBytes } from '../utils/pageParser';
import { loadPdfProxy } from '../utils/pdfRenderer';
import { triggerBytesDownload } from '../utils/pdfMerger';
import {
  applySignaturesToPdf,
  type PlacedSignature,
  type SavedSignature,
  type SignedPdfResult,
} from '../utils/pdfSigner';
import { generateSamplePdfBytes } from '../utils/samplePdf';
import { usePendingFiles } from '../context/PendingFileContext';
import { useAuth } from '../context/AuthContext';
import { useUploadValidator } from '../hooks/useUploadValidator';
import {
  consumePendingSignatureForPdf,
  getSavedSignaturesFromVault,
  saveSignatureToVault,
} from '../utils/signatureVault';
import { cn } from '../utils/cn';
import { HeroUpload } from '../components/HeroUpload';
import { ProcessingView } from '../components/ProcessingView';
import { SignatureModal } from '../components/SignatureModal';

export function SignPdfPage() {
  const { currentUser } = useAuth();
  const { consumePendingFiles } = usePendingFiles();
  const {
    validateFiles,
    validatePageCount,
    validateBeforeProcess,
    recordSuccess,
  } = useUploadValidator('sign-pdf');
  const filePickerRef = useRef<HTMLInputElement>(null);
  const pdfProxyRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const [stage, setStage] = useState<AppStage>('upload');
  const [docMeta, setDocMeta] = useState<PdfDocumentMeta | null>(null);
  const [activePage, setActivePage] = useState(1);
  const [pagePreviewUrl, setPagePreviewUrl] = useState<string | null>(null);
  const [pageAspectRatio, setPageAspectRatio] = useState(210 / 297);
  const pageCacheRef = useRef<Map<number, { url: string; aspect: number }>>(
    new Map()
  );

  const [savedSignatures, setSavedSignatures] = useState<SavedSignature[]>(() => {
    const pendingSig = consumePendingSignatureForPdf();
    return pendingSig ? [pendingSig] : [];
  });
  const [placements, setPlacements] = useState<PlacedSignature[]>([]);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const dragStateRef = useRef<{
    uid: string;
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    rectW: number;
    rectH: number;
  } | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [result, setResult] = useState<SignedPdfResult | null>(null);

  const cleanupDoc = useCallback(() => {
    for (const item of pageCacheRef.current.values()) {
      URL.revokeObjectURL(item.url);
    }
    pageCacheRef.current.clear();
    setPagePreviewUrl(null);
    if (pdfProxyRef.current) {
      pdfProxyRef.current.destroy().catch(() => {});
      pdfProxyRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => cleanupDoc();
  }, [cleanupDoc]);

  useEffect(() => {
    const proxy = pdfProxyRef.current;
    if (!proxy || !docMeta || stage !== 'workspace') return;

    const cached = pageCacheRef.current.get(activePage);
    if (cached) {
      setPagePreviewUrl(cached.url);
      setPageAspectRatio(cached.aspect);
      return;
    }

    let cancelled = false;
    setPagePreviewUrl(null);

    (async () => {
      try {
        const page = await proxy.getPage(activePage);
        const unscaled = page.getViewport({ scale: 1 });
        const scale = Math.min(2.2, Math.max(1, 920 / unscaled.width));
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;

        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
        );
        const aspect = canvas.width / Math.max(1, canvas.height);
        canvas.width = 0;
        canvas.height = 0;

        if (!blob) return;
        const url = URL.createObjectURL(blob);
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        pageCacheRef.current.set(activePage, { url, aspect });
        setPagePreviewUrl(url);
        setPageAspectRatio(aspect);
      } catch (err) {
        console.error('Render sign page error:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activePage, docMeta, stage]);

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

        const baseName = fileName.replace(/\.pdf$/i, '') || 'Tai_lieu';
        setDocMeta({ fileName, baseName, fileSize, totalPages, bytes });
        setActivePage(1);
        setPlacements([]);
        setSelectedUid(null);
        setResult(null);
        setStage('workspace');
      } catch (err) {
        console.error('Sign load error:', err);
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
      const bytes = await generateSamplePdfBytes();
      await initializeFromBytes(
        bytes,
        'PDF_VIET_PRO_Mau_6_Trang.pdf',
        bytes.byteLength
      );
    } catch (err) {
      console.error('Sample sign error:', err);
      setErrorMessage('Không thể tạo file PDF mẫu.');
    } finally {
      setIsGeneratingSample(false);
    }
  }, [initializeFromBytes]);

  const placeSignatureOnPage = (sig: SavedSignature, pageNum: number) => {
    const uid = `place-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newItem: PlacedSignature = {
      uid,
      signatureId: sig.id,
      dataUrl: sig.dataUrl,
      pageNumber: pageNum,
      xRatio: 0.56,
      yRatio: 0.72,
      wRatio: 0.28,
      aspectRatio: sig.aspectRatio,
    };
    setPlacements((prev) => [...prev, newItem]);
    setSelectedUid(uid);
  };

  useEffect(() => {
    if (!currentUser) return;
    const vaulted = getSavedSignaturesFromVault(currentUser.id);
    if (vaulted.length === 0) return;
    setSavedSignatures((prev) => {
      const ids = new Set(prev.map((p) => p.id));
      const merged = [...prev];
      for (const s of vaulted) {
        if (!ids.has(s.id)) merged.push(s);
      }
      return merged;
    });
  }, [currentUser]);

  const handleCreateSignature = (sig: SavedSignature) => {
    setSavedSignatures((prev) => [sig, ...prev]);
    if (currentUser) {
      saveSignatureToVault(currentUser.id, sig);
    }
    placeSignatureOnPage(sig, activePage);
  };

  const handleApplyToAllPages = (uid: string) => {
    if (!docMeta) return;
    const target = placements.find((p) => p.uid === uid);
    if (!target) return;

    setPlacements((prev) => {
      const existingPages = new Set(
        prev
          .filter((p) => p.signatureId === target.signatureId)
          .map((p) => p.pageNumber)
      );
      const additions: PlacedSignature[] = [];
      for (let p = 1; p <= docMeta.totalPages; p++) {
        if (!existingPages.has(p)) {
          additions.push({
            ...target,
            uid: `place-${Date.now()}-${p}-${Math.random().toString(36).slice(2, 5)}`,
            pageNumber: p,
          });
        }
      }
      return [...prev, ...additions];
    });
  };

  const startSigPointer = (
    e: React.PointerEvent<HTMLElement>,
    item: PlacedSignature,
    mode: 'move' | 'resize'
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const container = stageRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    setSelectedUid(item.uid);

    dragStateRef.current = {
      uid: item.uid,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: item.xRatio,
      origY: item.yRatio,
      origW: item.wRatio,
      rectW: Math.max(1, rect.width),
      rectH: Math.max(1, rect.height),
    };
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds) return;
      const dx = (e.clientX - ds.startClientX) / ds.rectW;
      const dy = (e.clientY - ds.startClientY) / ds.rectH;

      setPlacements((prev) =>
        prev.map((p) => {
          if (p.uid !== ds.uid) return p;
          if (ds.mode === 'move') {
            const hRatio = p.wRatio / Math.max(0.1, p.aspectRatio) * pageAspectRatio;
            const nextX = Math.max(0, Math.min(1 - p.wRatio, ds.origX + dx));
            const nextY = Math.max(
              0,
              Math.min(Math.max(0.05, 1 - hRatio), ds.origY + dy)
            );
            return { ...p, xRatio: nextX, yRatio: nextY };
          }
          const nextW = Math.max(0.1, Math.min(0.72 - p.xRatio, ds.origW + dx));
          return { ...p, wRatio: nextW };
        })
      );
    };

    const onUp = () => {
      dragStateRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [pageAspectRatio]);

  const handleSaveSigned = async () => {
    if (!docMeta || placements.length === 0) return;
    if (!validateBeforeProcess()) return;
    setStage('processing');
    setProgress(8);
    setStatusText('Đang chuẩn bị chèn chữ ký vào PDF...');
    try {
      const res = await applySignaturesToPdf(
        docMeta.bytes,
        docMeta.baseName,
        placements,
        (pct, text) => {
          setProgress(pct);
          setStatusText(text);
        }
      );
      setResult(res);
      recordSuccess(docMeta.fileName, docMeta.fileSize);
      setStage('done');
    } catch (err) {
      console.error('Sign PDF error:', err);
      setErrorMessage('Đã xảy ra lỗi khi lưu tệp PDF đã ký.');
      setStage('workspace');
    }
  };

  const handleReset = () => {
    cleanupDoc();
    setDocMeta(null);
    setPlacements([]);
    setResult(null);
    setErrorMessage(null);
    setStage('upload');
  };

  const activePlacements = placements.filter((p) => p.pageNumber === activePage);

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

      <SignatureModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onCreate={handleCreateSignature}
      />

      <AnimatePresence mode="wait">
        {stage === 'upload' && (
          <motion.div
            key="sign-upload"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {savedSignatures.length > 0 && (
              <div className="mx-auto max-w-2xl px-4 pt-6">
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-center text-xs font-bold text-emerald-800 shadow-2xs">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    Đã nạp sẵn {savedSignatures.length} chữ ký vào kho cá nhân! Hãy
                    tải tệp PDF lên để chèn ngay.
                  </span>
                </div>
              </div>
            )}
            <HeroUpload
              onFileSelected={handleFileSelected}
              onLoadSample={handleLoadSample}
              isLoading={isLoading}
              isGeneratingSample={isGeneratingSample}
              errorMessage={errorMessage}
              eyebrow="Vẽ tay, chữ ký nghệ thuật hoặc tải ảnh lọc nền trắng"
              titlePrefix="Ký tên &"
              titleAccent="Chèn chữ ký PDF"
              subtitle="Tạo chữ ký điện tử trong vài giây, kéo thả và điều chỉnh kích thước trực tiếp trên từng trang tài liệu PDF ngay trên trình duyệt."
              ctaLabel="Chọn tệp PDF cần ký"
              sampleLabel="Dùng thử với file PDF mẫu (6 trang)"
            />
          </motion.div>
        )}

        {stage === 'workspace' && docMeta && (
          <motion.div
            key="sign-workspace"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row"
          >
            {/* Left 70%: Large Centered Interactive PDF Canvas */}
            <div className="flex w-full flex-col bg-slate-100/80 lg:w-[70%]">
              <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-[#E5322D]">
                    <PenTool className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {docMeta.fileName}
                    </p>
                    <p className="text-xs text-slate-500">
                      Trang {activePage} / {docMeta.totalPages} • Kéo thả hoặc
                      kéo góc chữ ký để căn chỉnh
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1">
                    <button
                      type="button"
                      disabled={activePage <= 1}
                      onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                      className="cursor-pointer rounded-lg p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="px-2 text-xs font-bold text-slate-800">
                      Trang {activePage}/{docMeta.totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={activePage >= docMeta.totalPages}
                      onClick={() =>
                        setActivePage((p) =>
                          Math.min(docMeta.totalPages, p + 1)
                        )
                      }
                      className="cursor-pointer rounded-lg p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                    >
                      <ChevronRight className="h-4 w-4" />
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

              {/* Centered Interactive Page Stage */}
              <div className="flex flex-1 items-center justify-center p-4 sm:p-8">
                <div
                  ref={stageRef}
                  onClick={() => setSelectedUid(null)}
                  style={{ aspectRatio: String(pageAspectRatio) }}
                  className="relative w-full max-w-[560px] overflow-hidden rounded-2xl border border-slate-300/80 bg-white shadow-xl select-none"
                >
                  {pagePreviewUrl ? (
                    <img
                      src={pagePreviewUrl}
                      alt={`Trang ${activePage}`}
                      draggable={false}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="skeleton-shimmer h-full w-full" />
                  )}

                  {/* Interactive Signature Overlays */}
                  {activePlacements.map((item) => {
                    const isSelected = selectedUid === item.uid;
                    return (
                      <div
                        key={item.uid}
                        onPointerDown={(e) => startSigPointer(e, item, 'move')}
                        style={{
                          left: `${item.xRatio * 100}%`,
                          top: `${item.yRatio * 100}%`,
                          width: `${item.wRatio * 100}%`,
                          touchAction: 'none',
                        }}
                        className={cn(
                          'group absolute cursor-move rounded-lg p-1 transition-shadow',
                          isSelected
                            ? 'border-2 border-[#E5322D] bg-rose-500/5 shadow-md'
                            : 'border border-dashed border-slate-400/70 hover:border-[#E5322D]'
                        )}
                      >
                        <img
                          src={item.dataUrl}
                          alt="Chữ ký đã đặt"
                          draggable={false}
                          className="h-auto w-full object-contain"
                        />

                        {/* Delete Button */}
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setPlacements((prev) =>
                              prev.filter((p) => p.uid !== item.uid)
                            );
                          }}
                          title="Xóa chữ ký này"
                          className="absolute -top-2.5 -right-2.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-[#E5322D] text-white shadow-sm hover:scale-110"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>

                        {/* Resize Corner Handle */}
                        <div
                          onPointerDown={(e) =>
                            startSigPointer(e, item, 'resize')
                          }
                          title="Kéo để phóng to / thu nhỏ chữ ký"
                          style={{ touchAction: 'none' }}
                          className="absolute -right-2 -bottom-2 h-4.5 w-4.5 cursor-nwse-resize rounded-full border-2 border-white bg-[#E5322D] shadow-sm"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right 30%: Signature Palette & Actions */}
            <aside className="flex w-full shrink-0 flex-col border-t border-slate-200/80 bg-white lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:w-[30%] lg:min-w-[330px] lg:max-w-[430px] lg:border-t-0 lg:border-l">
              <div className="border-b border-slate-200/80 p-5">
                <h2 className="text-base font-extrabold text-slate-900">
                  Bảng chữ ký điện tử
                </h2>
                <p className="text-xs text-slate-500">
                  Tạo chữ ký và đặt lên bất kỳ trang nào của tệp PDF
                </p>

                <button
                  type="button"
                  onClick={() => setIsModalOpen(true)}
                  className="mt-4 flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-rose-300 bg-rose-50/50 py-3 text-xs font-extrabold text-[#E5322D] transition-colors hover:border-[#E5322D] hover:bg-rose-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>+ Tạo chữ ký mới</span>
                </button>
              </div>

              <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
                {/* Saved Signatures */}
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    Chữ ký của bạn ({savedSignatures.length})
                  </p>
                  {savedSignatures.length === 0 ? (
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
                      Chưa có chữ ký nào. Bấm <strong>&ldquo;+ Tạo chữ ký mới&rdquo;</strong> ở trên để bắt đầu.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {savedSignatures.map((sig) => (
                        <div
                          key={sig.id}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-2.5"
                        >
                          <div className="flex h-12 w-28 items-center justify-center rounded-xl bg-white p-1.5 ring-1 ring-slate-200/70">
                            <img
                              src={sig.dataUrl}
                              alt={sig.label}
                              className="max-h-9 object-contain"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => placeSignatureOnPage(sig, activePage)}
                            className="cursor-pointer rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#E5322D]"
                          >
                            + Đặt lên Trang {activePage}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Placed Signatures List */}
                {placements.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                      Chữ ký đã gắn trên tài liệu ({placements.length})
                    </p>
                    <div className="space-y-2">
                      {placements.map((item, idx) => (
                        <div
                          key={item.uid}
                          onClick={() => {
                            setActivePage(item.pageNumber);
                            setSelectedUid(item.uid);
                          }}
                          className={cn(
                            'flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-2.5 text-xs transition-colors',
                            selectedUid === item.uid
                              ? 'border-[#E5322D] bg-rose-50/40'
                              : 'border-slate-200/80 bg-white hover:bg-slate-50'
                          )}
                        >
                          <span className="font-bold text-slate-800">
                            Chữ ký #{idx + 1} • Trang {item.pageNumber}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleApplyToAllPages(item.uid);
                              }}
                              title="Áp dụng cho tất cả các trang"
                              className="rounded-lg bg-slate-100 p-1.5 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                            >
                              <CopyCheck className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPlacements((prev) =>
                                  prev.filter((p) => p.uid !== item.uid)
                                );
                              }}
                              title="Xóa chữ ký"
                              className="rounded-lg bg-slate-100 p-1.5 text-slate-600 hover:bg-rose-50 hover:text-[#E5322D]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="border-t border-slate-200/80 bg-white p-4">
                {placements.length === 0 && (
                  <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      Vui lòng tạo và đặt ít nhất <strong>1 chữ ký</strong> lên
                      trang PDF trước khi lưu.
                    </span>
                  </div>
                )}

                <motion.button
                  type="button"
                  disabled={placements.length === 0}
                  whileHover={placements.length > 0 ? { y: -1, scale: 1.01 } : undefined}
                  whileTap={placements.length > 0 ? { scale: 0.99 } : undefined}
                  onClick={handleSaveSigned}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#E5322D] px-5 py-3.5 text-white shadow-[0_12px_28px_-8px_rgba(229,50,45,0.55)] hover:bg-[#d32823] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
                >
                  <span className="flex items-center gap-2 text-base font-bold">
                    <PenTool className="h-4.5 w-4.5" />
                    <span>Lưu PDF đã ký</span>
                    <ArrowRight className="h-4 w-4" />
                  </span>
                  <span className="rounded-xl bg-white/20 px-2.5 py-1 text-xs font-bold">
                    {placements.length} chữ ký
                  </span>
                </motion.button>
              </div>
            </aside>
          </motion.div>
        )}

        {stage === 'processing' && docMeta && (
          <motion.div
            key="sign-processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ProcessingView
              progress={progress}
              statusText={statusText}
              fileName={docMeta.fileName}
              title="PDF VIỆT PRO đang gắn chữ ký điện tử..."
            />
          </motion.div>
        )}

        {stage === 'done' && result && (
          <motion.div
            key="sign-done"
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
                Ký tên tài liệu PDF thành công!
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Đã gắn <strong>{result.signatureCount} chữ ký</strong> •{' '}
                {result.pageCount} trang •{' '}
                <strong>{formatBytes(result.size)}</strong>
              </p>

              <div className="mt-6 flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-left">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-[#E5322D]">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {result.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    Tệp PDF đã được gắn chữ ký cố định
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
                  <span>Ký tệp PDF khác</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
