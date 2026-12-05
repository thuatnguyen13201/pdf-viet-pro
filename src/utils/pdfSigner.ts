import { PDFDocument, type PDFImage } from 'pdf-lib';

export interface SavedSignature {
  id: string;
  label: string;
  dataUrl: string;
  aspectRatio: number; // width / height
}

export interface PlacedSignature {
  uid: string;
  signatureId: string;
  dataUrl: string;
  pageNumber: number; // 1-based
  xRatio: number; // 0..1 from left
  yRatio: number; // 0..1 from top
  wRatio: number; // 0.08..0.75 of page width
  aspectRatio: number;
}

export interface SignedPdfResult {
  name: string;
  pageCount: number;
  signatureCount: number;
  size: number;
  bytes: Uint8Array;
}

export function trimTransparentCanvas(
  sourceCanvas: HTMLCanvasElement,
  padding = 12
): { dataUrl: string; aspectRatio: number } {
  const ctx = sourceCanvas.getContext('2d');
  if (!ctx) {
    return {
      dataUrl: sourceCanvas.toDataURL('image/png'),
      aspectRatio: sourceCanvas.width / Math.max(1, sourceCanvas.height),
    };
  }

  const { width, height } = sourceCanvas;
  const imgData = ctx.getImageData(0, 0, width, height).data;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = imgData[(y * width + x) * 4 + 3];
      if (alpha > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return {
      dataUrl: sourceCanvas.toDataURL('image/png'),
      aspectRatio: 2.5,
    };
  }

  const cropX = Math.max(0, minX - padding);
  const cropY = Math.max(0, minY - padding);
  const cropW = Math.min(width - cropX, maxX - minX + 1 + padding * 2);
  const cropH = Math.min(height - cropY, maxY - minY + 1 + padding * 2);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = cropW;
  outCanvas.height = cropH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    return {
      dataUrl: sourceCanvas.toDataURL('image/png'),
      aspectRatio: cropW / Math.max(1, cropH),
    };
  }

  outCtx.drawImage(sourceCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  const dataUrl = outCanvas.toDataURL('image/png');
  const aspectRatio = cropW / Math.max(1, cropH);
  outCanvas.width = 0;
  outCanvas.height = 0;

  return { dataUrl, aspectRatio };
}

export async function renderTypedSignature(
  name: string,
  fontFamily: string,
  colorHex: string
): Promise<{ dataUrl: string; aspectRatio: number }> {
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // continue
    }
  }

  const text = name.trim() || 'Nguyễn Minh Anh';
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 280;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể tạo ảnh chữ ký.');

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = colorHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let fontSize = 112;
  ctx.font = `700 ${fontSize}px ${fontFamily}`;
  while (ctx.measureText(text).width > 860 && fontSize > 44) {
    fontSize -= 6;
    ctx.font = `700 ${fontSize}px ${fontFamily}`;
  }

  ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  const trimmed = trimTransparentCanvas(canvas, 16);
  canvas.width = 0;
  canvas.height = 0;
  return trimmed;
}

export async function removeWhiteBackground(
  file: File,
  threshold = 225
): Promise<{ dataUrl: string; aspectRatio: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Không thể đọc ảnh chữ ký.'));
      img.src = url;
    });

    const maxDim = 900;
    const scale = Math.min(
      1,
      maxDim / Math.max(1, img.naturalWidth, img.naturalHeight)
    );
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không thể xử lý ảnh chữ ký.');

    ctx.drawImage(img, 0, 0, w, h);
    const frame = ctx.getImageData(0, 0, w, h);
    const data = frame.data;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const avg = (r + g + b) / 3;
      if (r >= threshold && g >= threshold && b >= threshold) {
        data[i + 3] = 0;
      } else if (avg >= threshold - 25) {
        // Soft edge feathering
        const factor = Math.max(0, Math.min(1, (threshold - avg) / 25));
        data[i + 3] = Math.round(data[i + 3] * factor);
      }
    }

    ctx.putImageData(frame, 0, 0);
    const trimmed = trimTransparentCanvas(canvas, 10);
    canvas.width = 0;
    canvas.height = 0;
    return trimmed;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function dataUrlToBytes(dataUrl: string): Promise<Uint8Array> {
  const res = await fetch(dataUrl);
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

export async function applySignaturesToPdf(
  sourceBytes: Uint8Array,
  baseName: string,
  placements: PlacedSignature[],
  onProgress: (percent: number, statusText: string) => void
): Promise<SignedPdfResult> {
  onProgress(12, 'Đang tải tệp PDF gốc...');
  const pdfDoc = await PDFDocument.load(sourceBytes);
  const pages = pdfDoc.getPages();

  const embeddedCache = new Map<string, PDFImage>();

  for (let i = 0; i < placements.length; i++) {
    const item = placements[i];
    const pct = Math.min(92, Math.round(18 + ((i + 1) / placements.length) * 72));
    onProgress(
      pct,
      `Đang chèn chữ ký ${i + 1}/${placements.length} vào Trang ${item.pageNumber}...`
    );

    const page = pages[item.pageNumber - 1];
    if (!page) continue;

    let embedded = embeddedCache.get(item.signatureId);
    if (!embedded) {
      const pngBytes = await dataUrlToBytes(item.dataUrl);
      embedded = await pdfDoc.embedPng(pngBytes);
      embeddedCache.set(item.signatureId, embedded);
    }

    const { width: pageW, height: pageH } = page.getSize();
    const drawW = item.wRatio * pageW;
    const drawH = drawW / Math.max(0.1, item.aspectRatio);
    const pdfX = item.xRatio * pageW;
    const pdfY = pageH - item.yRatio * pageH - drawH;

    page.drawImage(embedded, {
      x: pdfX,
      y: pdfY,
      width: drawW,
      height: drawH,
    });
  }

  onProgress(96, 'Đang đóng gói tệp PDF đã ký...');
  const bytes = await pdfDoc.save();
  onProgress(100, 'Ký tên PDF hoàn tất!');
  await new Promise((r) => setTimeout(r, 180));

  const cleanBase = baseName.replace(/\.pdf$/i, '').trim() || 'Tai_lieu';
  return {
    name: `${cleanBase}_Da_Ky.pdf`,
    pageCount: pages.length,
    signatureCount: placements.length,
    size: bytes.byteLength,
    bytes,
  };
}
