import { PDFDocument } from 'pdf-lib';
import { loadPdfProxy } from './pdfRenderer';

export interface MergeFileItem {
  id: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  thumbnailUrl: string;
  bytes: Uint8Array;
}

export interface MergeResult {
  name: string;
  pageCount: number;
  size: number;
  bytes: Uint8Array;
}

async function renderFirstPageThumbnail(bytes: Uint8Array): Promise<string> {
  const proxy = await loadPdfProxy(bytes);
  try {
    const page = await proxy.getPage(1);
    const unscaled = page.getViewport({ scale: 1 });
    const scale = Math.min(1.6, Math.max(0.4, 340 / unscaled.width));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Không thể khởi tạo Canvas xem trước');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Lỗi tạo ảnh thumbnail'))),
        'image/jpeg',
        0.85
      );
    });

    canvas.width = 0;
    canvas.height = 0;

    return URL.createObjectURL(blob);
  } finally {
    await proxy.destroy().catch(() => {});
  }
}

export async function loadMergeFileItem(
  bytes: Uint8Array,
  fileName: string,
  fileSize: number,
  indexSeed: number
): Promise<MergeFileItem> {
  const pdfDoc = await PDFDocument.load(bytes);
  const pageCount = pdfDoc.getPageCount();
  if (pageCount < 1) {
    throw new Error(`Tệp "${fileName}" không có trang nào.`);
  }

  const thumbnailUrl = await renderFirstPageThumbnail(bytes);

  return {
    id: `merge-${Date.now()}-${indexSeed}-${Math.random().toString(36).slice(2, 7)}`,
    fileName,
    fileSize,
    pageCount,
    thumbnailUrl,
    bytes,
  };
}

export async function mergePdfFiles(
  items: MergeFileItem[],
  onProgress: (percent: number, statusText: string) => void
): Promise<MergeResult> {
  onProgress(10, 'Đang khởi tạo tài liệu PDF đích...');
  const mergedDoc = await PDFDocument.create();
  let totalPages = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const pct = Math.min(90, Math.round(12 + ((i + 1) / items.length) * 76));
    onProgress(pct, `Đang gộp tệp ${i + 1}/${items.length}: ${item.fileName}...`);

    const srcDoc = await PDFDocument.load(item.bytes);
    const indices = srcDoc.getPageIndices();
    const copiedPages = await mergedDoc.copyPages(srcDoc, indices);

    for (const page of copiedPages) {
      mergedDoc.addPage(page);
    }
    totalPages += copiedPages.length;

    await new Promise((r) => setTimeout(r, 20));
  }

  onProgress(95, 'Đang đóng gói tệp PDF hoàn chỉnh...');
  const bytes = await mergedDoc.save();
  onProgress(100, 'Gộp tệp PDF thành công!');
  await new Promise((r) => setTimeout(r, 200));

  return {
    name: 'PDF_VIET_PRO_Da_Gop.pdf',
    pageCount: totalPages,
    size: bytes.byteLength,
    bytes,
  };
}

export function triggerBytesDownload(bytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
