import { PDFDocument, degrees, type PDFImage, type PDFPage } from 'pdf-lib';

export type WatermarkType = 'text' | 'image';
export type WatermarkLayout = 'center' | 'tile';

export interface WatermarkOptions {
  type: WatermarkType;
  text: string;
  textColorHex: string;
  fontSize: number;
  imageDataUrl: string | null;
  imageScalePct: number;
  angleDeg: number; // CSS clockwise degrees, e.g. -45
  opacityPct: number; // 10 - 100
  layout: WatermarkLayout;
}

export interface WatermarkResult {
  name: string;
  pageCount: number;
  size: number;
  bytes: Uint8Array;
}

export function generateSampleLogoDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 140;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Outer pill border
  ctx.strokeStyle = '#E5322D';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(10, 10, 460, 120, 26);
  ctx.stroke();

  // Coral icon badge
  ctx.fillStyle = '#E5322D';
  ctx.beginPath();
  ctx.roundRect(28, 30, 80, 80, 18);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 34px "Be Vietnam Pro", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PDF', 68, 72);

  // Brand text
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 40px "Be Vietnam Pro", Arial, sans-serif';
  ctx.fillText('PDF VIỆT PRO', 128, 60);

  ctx.fillStyle = '#E5322D';
  ctx.font = '700 20px "Be Vietnam Pro", Arial, sans-serif';
  ctx.fillText('BẢN QUYỀN CHÍNH THỨC', 128, 98);

  return canvas.toDataURL('image/png');
}

async function renderTextWatermarkToPngBytes(
  text: string,
  colorHex: string,
  fontSizePt: number
): Promise<{ bytes: Uint8Array; widthPt: number; heightPt: number }> {
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore
    }
  }

  const label = text.trim() || 'PDF VIỆT PRO';
  const scale = 3;
  const fontStack = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
  const pxFontSize = fontSizePt * scale;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) throw new Error('Không thể khởi tạo Canvas Watermark');
  mCtx.font = `800 ${pxFontSize}px ${fontStack}`;
  const metrics = mCtx.measureText(label);

  const canvasW = Math.max(80, Math.ceil(metrics.width + 48 * scale));
  const canvasH = Math.max(60, Math.ceil(pxFontSize * 1.45 + 24 * scale));

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể khởi tạo Canvas Watermark');

  ctx.clearRect(0, 0, canvasW, canvasH);
  ctx.font = `800 ${pxFontSize}px ${fontStack}`;
  ctx.fillStyle = colorHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, canvasW / 2, canvasH / 2);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Lỗi tạo ảnh Watermark'))),
      'image/png'
    );
  });

  const bytes = new Uint8Array(await blob.arrayBuffer());
  canvas.width = 0;
  canvas.height = 0;

  return {
    bytes,
    widthPt: canvasW / scale,
    heightPt: canvasH / scale,
  };
}

async function dataUrlToPngBytes(dataUrl: string): Promise<Uint8Array> {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Không thể tải ảnh Watermark.'));
    img.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || 400;
  canvas.height = img.naturalHeight || 200;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể xử lý ảnh Watermark.');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Lỗi chuyển đổi ảnh PNG.'))),
      'image/png'
    );
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  canvas.width = 0;
  canvas.height = 0;
  return bytes;
}

function drawCenteredRotatedImage(
  page: PDFPage,
  embedded: PDFImage,
  cx: number,
  cy: number,
  width: number,
  height: number,
  cssAngleDeg: number,
  opacity: number
) {
  // pdf-lib rotates counter-clockwise around bottom-left (x, y)
  const pdfAngleDeg = -cssAngleDeg;
  const rad = (pdfAngleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const halfW = width / 2;
  const halfH = height / 2;
  const x = cx - (halfW * cos - halfH * sin);
  const y = cy - (halfW * sin + halfH * cos);

  page.drawImage(embedded, {
    x,
    y,
    width,
    height,
    rotate: degrees(pdfAngleDeg),
    opacity,
  });
}

export async function applyWatermarkToPdf(
  sourceBytes: Uint8Array,
  baseName: string,
  options: WatermarkOptions,
  onProgress: (percent: number, statusText: string) => void
): Promise<WatermarkResult> {
  onProgress(10, 'Đang đọc tài liệu PDF gốc...');
  const pdfDoc = await PDFDocument.load(sourceBytes);

  let embeddedImage: PDFImage;
  let drawWidthPt = 200;
  let drawHeightPt = 80;

  if (options.type === 'text') {
    onProgress(22, 'Đang tạo lớp dấu bản quyền văn bản...');
    const rendered = await renderTextWatermarkToPngBytes(
      options.text,
      options.textColorHex,
      options.fontSize
    );
    embeddedImage = await pdfDoc.embedPng(rendered.bytes);
    drawWidthPt = rendered.widthPt;
    drawHeightPt = rendered.heightPt;
  } else {
    if (!options.imageDataUrl) {
      throw new Error('Vui lòng chọn hoặc tải ảnh Logo Watermark.');
    }
    onProgress(22, 'Đang xử lý ảnh Logo Watermark...');
    const pngBytes = await dataUrlToPngBytes(options.imageDataUrl);
    embeddedImage = await pdfDoc.embedPng(pngBytes);
    const ratio = embeddedImage.height / Math.max(1, embeddedImage.width);
    drawWidthPt = 595 * (options.imageScalePct / 100);
    drawHeightPt = drawWidthPt * ratio;
  }

  const pages = pdfDoc.getPages();
  const total = pages.length;
  const opacity = Math.max(0.05, Math.min(1, options.opacityPct / 100));

  for (let i = 0; i < total; i++) {
    const pct = Math.min(92, Math.round(28 + ((i + 1) / total) * 62));
    onProgress(pct, `Đang đóng dấu trang ${i + 1}/${total}...`);

    const page = pages[i];
    const { width, height } = page.getSize();

    if (options.layout === 'center') {
      drawCenteredRotatedImage(
        page,
        embeddedImage,
        width / 2,
        height / 2,
        drawWidthPt,
        drawHeightPt,
        options.angleDeg,
        opacity
      );
    } else {
      // 3x3 tiled grid across the page
      const tileScale = options.type === 'text' ? 0.62 : 0.55;
      const tW = drawWidthPt * tileScale;
      const tH = drawHeightPt * tileScale;
      const cols = [0.2, 0.5, 0.8];
      const rows = [0.18, 0.5, 0.82];

      for (const rx of cols) {
        for (const ry of rows) {
          drawCenteredRotatedImage(
            page,
            embeddedImage,
            width * rx,
            height * ry,
            tW,
            tH,
            options.angleDeg,
            opacity
          );
        }
      }
    }

    if (i % 5 === 0) {
      await new Promise((res) => setTimeout(res, 10));
    }
  }

  onProgress(96, 'Đang xuất tệp PDF đã đóng dấu...');
  const bytes = await pdfDoc.save();
  onProgress(100, 'Chèn Watermark hoàn tất!');
  await new Promise((res) => setTimeout(res, 180));

  const cleanBase = baseName.replace(/\.pdf$/i, '').trim() || 'Tai_lieu';
  return {
    name: `${cleanBase}_Da_Dong_Dau.pdf`,
    pageCount: total,
    size: bytes.byteLength,
    bytes,
  };
}
