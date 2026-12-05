import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export type PageNumberMode = 'single' | 'facing';

export type GridPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'middle-center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export type PageNumberFormat = 'number' | 'page-n' | 'page-n-of-m';

export interface PageNumberOptions {
  mode: PageNumberMode;
  position: GridPosition;
  format: PageNumberFormat;
  startFromPage: number;
  firstNumber: number;
  fontSize: number;
  colorHex: string;
}

export interface PageNumberResult {
  name: string;
  pageCount: number;
  size: number;
  bytes: Uint8Array;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.06, 0.09, 0.16];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

export function resolveEffectivePosition(
  position: GridPosition,
  mode: PageNumberMode,
  pageIndex1Based: number
): GridPosition {
  if (mode !== 'facing' || pageIndex1Based % 2 === 1) {
    return position;
  }
  // Mirror left/right on even pages for book/facing layout
  if (position.endsWith('-left')) {
    return position.replace('-left', '-right') as GridPosition;
  }
  if (position.endsWith('-right')) {
    return position.replace('-right', '-left') as GridPosition;
  }
  return position;
}

export function formatPageNumberLabel(
  pageIndex1Based: number,
  totalPages: number,
  options: PageNumberOptions
): string | null {
  if (pageIndex1Based < options.startFromPage) return null;
  const displayNum =
    options.firstNumber + (pageIndex1Based - options.startFromPage);
  const displayTotal =
    options.firstNumber + (totalPages - options.startFromPage);

  if (options.format === 'number') {
    return `${displayNum}`;
  }
  if (options.format === 'page-n') {
    return `Trang ${displayNum}`;
  }
  return `Trang ${displayNum} / ${displayTotal}`;
}

export async function applyPageNumbersToPdf(
  sourceBytes: Uint8Array,
  baseName: string,
  options: PageNumberOptions,
  onProgress: (percent: number, statusText: string) => void
): Promise<PageNumberResult> {
  onProgress(10, 'Đang đọc cấu trúc tệp PDF...');
  const pdfDoc = await PDFDocument.load(sourceBytes);
  const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pages = pdfDoc.getPages();
  const total = pages.length;
  const [r, g, b] = hexToRgbTuple(options.colorHex);
  const color = rgb(r, g, b);
  const marginPt = 28;

  for (let i = 0; i < total; i++) {
    const pageNum = i + 1;
    const pct = Math.min(92, Math.round(15 + ((i + 1) / total) * 75));
    onProgress(pct, `Đang đánh số trang ${pageNum}/${total}...`);

    const label = formatPageNumberLabel(pageNum, total, options);
    if (!label) continue;

    const page = pages[i];
    const { width, height } = page.getSize();
    const pos = resolveEffectivePosition(options.position, options.mode, pageNum);
    const textWidth = font.widthOfTextAtSize(label, options.fontSize);
    const textHeight = options.fontSize;

    let x = marginPt;
    if (pos.endsWith('-center')) {
      x = (width - textWidth) / 2;
    } else if (pos.endsWith('-right')) {
      x = Math.max(marginPt, width - marginPt - textWidth);
    }

    let y = marginPt;
    if (pos.startsWith('middle-')) {
      y = (height - textHeight) / 2;
    } else if (pos.startsWith('top-')) {
      y = Math.max(marginPt, height - marginPt - textHeight);
    }

    page.drawText(label, {
      x,
      y,
      size: options.fontSize,
      font,
      color,
    });

    if (i % 5 === 0) {
      await new Promise((res) => setTimeout(res, 10));
    }
  }

  onProgress(96, 'Đang lưu tệp PDF đã đánh số...');
  const bytes = await pdfDoc.save();
  onProgress(100, 'Đánh số trang PDF hoàn tất!');
  await new Promise((res) => setTimeout(res, 180));

  const cleanBase = baseName.replace(/\.pdf$/i, '').trim() || 'Tai_lieu';
  return {
    name: `${cleanBase}_Da_Danh_So.pdf`,
    pageCount: total,
    size: bytes.byteLength,
    bytes,
  };
}
