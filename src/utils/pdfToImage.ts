import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { loadPdfProxy } from './pdfRenderer';

export type ExportImageFormat = 'jpg' | 'png';
export type ExportImageDpi = 150 | 300;

export interface ConvertedImageItem {
  id: string;
  pageNumber: number;
  name: string;
  format: ExportImageFormat;
  width: number;
  height: number;
  size: number;
  blob: Blob;
  previewUrl: string;
}

export async function convertPdfToImages(
  sourceBytes: Uint8Array,
  baseName: string,
  pageNumbers: number[],
  format: ExportImageFormat,
  dpi: ExportImageDpi,
  onProgress: (percent: number, statusText: string) => void
): Promise<ConvertedImageItem[]> {
  onProgress(6, 'Đang mở tài liệu PDF...');
  const proxy = await loadPdfProxy(sourceBytes);
  const results: ConvertedImageItem[] = [];
  const cleanBase = baseName.replace(/\.pdf$/i, '').trim() || 'Tai_lieu';

  try {
    const total = pageNumbers.length;
    const targetScale = dpi / 72;

    for (let i = 0; i < total; i++) {
      const pageNumber = pageNumbers[i];
      const pct = Math.min(94, Math.round(10 + ((i + 1) / total) * 82));
      onProgress(
        pct,
        `Đang xuất trang ${pageNumber} (${i + 1}/${total}) ở mức ${dpi} DPI...`
      );

      const page = await proxy.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const maxEdge = Math.max(baseViewport.width, baseViewport.height);
      const safeScale =
        maxEdge * targetScale > 4200 ? 4200 / maxEdge : targetScale;
      const viewport = page.getViewport({ scale: safeScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Không thể khởi tạo Canvas xuất ảnh.');
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;

      const mimeType = format === 'jpg' ? 'image/jpeg' : 'image/png';
      const quality = format === 'jpg' ? 0.92 : undefined;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) =>
            b ? resolve(b) : reject(new Error('Không thể tạo tệp ảnh từ PDF.')),
          mimeType,
          quality
        );
      });

      const width = canvas.width;
      const height = canvas.height;
      canvas.width = 0;
      canvas.height = 0;

      results.push({
        id: `img-${pageNumber}-${Date.now()}`,
        pageNumber,
        name: `${cleanBase}_Trang_${pageNumber}.${format}`,
        format,
        width,
        height,
        size: blob.size,
        blob,
        previewUrl: URL.createObjectURL(blob),
      });

      await new Promise((r) => setTimeout(r, 15));
    }

    onProgress(100, 'Chuyển đổi PDF sang ảnh hoàn tất!');
    await new Promise((r) => setTimeout(r, 200));
    return results;
  } finally {
    await proxy.destroy().catch(() => {});
  }
}

export function downloadSingleImage(item: ConvertedImageItem): void {
  saveAs(item.blob, item.name);
}

export async function downloadImagesAsZip(
  items: ConvertedImageItem[],
  zipName = 'PDF_VIET_PRO_Anh.zip'
): Promise<void> {
  const zip = new JSZip();
  for (const item of items) {
    zip.file(item.name, item.blob);
  }
  const content = await zip.generateAsync({ type: 'blob' });
  saveAs(content, zipName);
}
