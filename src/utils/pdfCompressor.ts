import { PDFDocument } from 'pdf-lib';
import { loadPdfProxy } from './pdfRenderer';

export type CompressionLevel = 'extreme' | 'recommended' | 'light';

export interface CompressionPreset {
  id: CompressionLevel;
  title: string;
  subtitle: string;
  estimatedBadge: string;
  renderScale: number;
  jpegQuality: number;
  recommended?: boolean;
}

export const COMPRESSION_PRESETS: CompressionPreset[] = [
  {
    id: 'extreme',
    title: 'Nén cực đại',
    subtitle:
      'Giảm dung lượng tối đa, chất lượng đủ đọc — tối ưu gửi qua Email hoặc Zalo.',
    estimatedBadge: 'Giảm ~55–75%',
    renderScale: 0.95,
    jpegQuality: 0.42,
  },
  {
    id: 'recommended',
    title: 'Nén khuyến nghị',
    subtitle:
      'Cân bằng tốt nhất giữa dung lượng gọn nhẹ và độ sắc nét văn bản.',
    estimatedBadge: 'Giảm ~35–55%',
    renderScale: 1.35,
    jpegQuality: 0.65,
    recommended: true,
  },
  {
    id: 'light',
    title: 'Nén nhẹ',
    subtitle:
      'Giữ độ phân giải cao nhất, tối ưu hóa cấu trúc ảnh và luồng dữ liệu.',
    estimatedBadge: 'Giảm ~15–30%',
    renderScale: 1.75,
    jpegQuality: 0.84,
  },
];

export interface CompressionResult {
  name: string;
  pageCount: number;
  originalSize: number;
  compressedSize: number;
  savedPercent: number;
  bytes: Uint8Array;
  level: CompressionLevel;
}

export async function compressPdfDocument(
  sourceBytes: Uint8Array,
  baseName: string,
  level: CompressionLevel,
  onProgress: (percent: number, statusText: string) => void
): Promise<CompressionResult> {
  const preset =
    COMPRESSION_PRESETS.find((p) => p.id === level) ?? COMPRESSION_PRESETS[1];

  onProgress(6, 'Đang phân tích cấu trúc tài liệu PDF...');
  const proxy = await loadPdfProxy(sourceBytes);

  try {
    const totalPages = proxy.numPages;
    const outDoc = await PDFDocument.create();

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const pct = Math.min(92, Math.round(10 + (pageNum / totalPages) * 80));
      onProgress(pct, `Đang nén trang ${pageNum} / ${totalPages}...`);

      const page = await proxy.getPage(pageNum);
      const pointViewport = page.getViewport({ scale: 1 });
      const renderViewport = page.getViewport({ scale: preset.renderScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(renderViewport.width));
      canvas.height = Math.max(1, Math.floor(renderViewport.height));

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Không thể khởi tạo Canvas để nén trang PDF.');
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvasContext: ctx,
        viewport: renderViewport,
      }).promise;

      const jpegBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) =>
            b ? resolve(b) : reject(new Error('Không thể nén ảnh trang PDF.')),
          'image/jpeg',
          preset.jpegQuality
        );
      });

      const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
      const embeddedJpg = await outDoc.embedJpg(jpegBytes);

      const newPage = outDoc.addPage([
        pointViewport.width,
        pointViewport.height,
      ]);
      newPage.drawImage(embeddedJpg, {
        x: 0,
        y: 0,
        width: pointViewport.width,
        height: pointViewport.height,
      });

      // Release canvas backing store immediately
      canvas.width = 0;
      canvas.height = 0;

      await new Promise((r) => setTimeout(r, 12));
    }

    onProgress(96, 'Đang tối ưu và đóng gói tệp PDF...');
    const compressedBytes = await outDoc.save({ useObjectStreams: true });

    const originalSize = sourceBytes.byteLength;
    const compressedSize = compressedBytes.byteLength;
    const rawPercent =
      originalSize > 0
        ? Math.round(((originalSize - compressedSize) / originalSize) * 100)
        : 0;

    onProgress(100, 'Nén PDF thành công!');
    await new Promise((r) => setTimeout(r, 200));

    const cleanBase = baseName.replace(/\.pdf$/i, '').trim() || 'Tai_lieu';
    return {
      name: `${cleanBase}_Da_Nen.pdf`,
      pageCount: totalPages,
      originalSize,
      compressedSize,
      savedPercent: rawPercent,
      bytes: compressedBytes,
      level,
    };
  } finally {
    await proxy.destroy().catch(() => {});
  }
}
