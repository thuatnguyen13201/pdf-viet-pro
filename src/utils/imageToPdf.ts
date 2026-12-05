import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { PDFDocument } from 'pdf-lib';

export type PageOrientation = 'portrait' | 'landscape';
export type PageSizePreset = 'a4' | 'letter' | 'fit';
export type PageMarginPreset = 'none' | 'small' | 'large';

export interface ImageSourceItem {
  id: string;
  fileName: string;
  fileSize: number;
  width: number;
  height: number;
  mimeType: string;
  previewUrl: string;
  bytes: Uint8Array;
}

export interface ImageToPdfOptions {
  orientation: PageOrientation;
  pageSize: PageSizePreset;
  margin: PageMarginPreset;
  mergeAll: boolean;
}

export interface ImagePdfOutput {
  id: string;
  name: string;
  pageCount: number;
  size: number;
  bytes: Uint8Array;
}

const MARGIN_POINTS: Record<PageMarginPreset, number> = {
  none: 0,
  small: 24,
  large: 56,
};

function readImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () =>
      resolve({ width: img.naturalWidth || 800, height: img.naturalHeight || 600 });
    img.onerror = () => reject(new Error('Không thể đọc kích thước ảnh.'));
    img.src = url;
  });
}

export async function loadImageItem(
  file: File,
  seed = 0
): Promise<ImageSourceItem> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const previewUrl = URL.createObjectURL(file);
  try {
    const dims = await readImageDimensions(previewUrl);
    return {
      id: `img-${Date.now()}-${seed}-${Math.random().toString(36).slice(2, 7)}`,
      fileName: file.name,
      fileSize: file.size,
      width: dims.width,
      height: dims.height,
      mimeType: file.type || 'image/png',
      previewUrl,
      bytes,
    };
  } catch (err) {
    URL.revokeObjectURL(previewUrl);
    throw err;
  }
}

export async function generateSampleImages(): Promise<ImageSourceItem[]> {
  const specs = [
    {
      name: 'Anh_mau_1_Hop_dong.png',
      bg: '#FFF1F2',
      accent: '#E5322D',
      title: 'Tài liệu scan 01',
      subtitle: 'Hóa đơn dịch vụ số hóa PDF VIỆT PRO',
    },
    {
      name: 'Anh_mau_2_Bieu_do.png',
      bg: '#EEF2FF',
      accent: '#4F46E5',
      title: 'Ảnh chụp 02',
      subtitle: 'Biểu đồ tổng hợp hiệu suất Quý I/2026',
    },
    {
      name: 'Anh_mau_3_Xac_nhan.png',
      bg: '#ECFDF5',
      accent: '#059669',
      title: 'Chứng từ 03',
      subtitle: 'Biên bản bàn giao hồ sơ điện tử',
    },
  ];

  const items: ImageSourceItem[] = [];

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1200;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không thể tạo ảnh mẫu');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = spec.bg;
    ctx.fillRect(48, 48, 804, 1104);

    ctx.fillStyle = spec.accent;
    ctx.fillRect(48, 48, 804, 24);

    ctx.fillStyle = spec.accent;
    ctx.font = 'bold 28px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText('PDF VIỆT PRO • ẢNH MẪU', 96, 150);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 54px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(spec.title, 96, 250);

    ctx.fillStyle = '#475569';
    ctx.font = '500 26px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(spec.subtitle, 96, 315);

    // Decorative graphic bars
    for (let b = 0; b < 5; b++) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(96, 410 + b * 120, 708, 88);
      ctx.fillStyle = spec.accent;
      ctx.fillRect(96, 410 + b * 120, 14, 88);
      ctx.fillStyle = '#334155';
      ctx.font = '600 22px "Be Vietnam Pro", Arial, sans-serif';
      ctx.fillText(`Mục nội dung số ${b + 1} — Dữ liệu mẫu sắc nét`, 136, 462 + b * 120);
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Lỗi tạo ảnh mẫu'))),
        'image/png'
      );
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const previewUrl = URL.createObjectURL(blob);

    items.push({
      id: `sample-img-${i + 1}-${Date.now()}`,
      fileName: spec.name,
      fileSize: blob.size,
      width: 900,
      height: 1200,
      mimeType: 'image/png',
      previewUrl,
      bytes,
    });
  }

  return items;
}

async function embedImageSafe(pdfDoc: PDFDocument, item: ImageSourceItem) {
  const lower = item.fileName.toLowerCase();
  const isJpg =
    item.mimeType === 'image/jpeg' ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg');
  const isPng = item.mimeType === 'image/png' || lower.endsWith('.png');

  if (isJpg) {
    try {
      return await pdfDoc.embedJpg(item.bytes);
    } catch {
      // Fallback via canvas if malformed JPEG header
    }
  }
  if (isPng) {
    try {
      return await pdfDoc.embedPng(item.bytes);
    } catch {
      // Fallback via canvas
    }
  }

  // Convert WebP or non-standard image via canvas -> PNG bytes
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`Không thể đọc ảnh ${item.fileName}`));
    img.src = item.previewUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || item.width;
  canvas.height = img.naturalHeight || item.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể khởi tạo Canvas chuyển ảnh');
  ctx.drawImage(img, 0, 0);

  const pngBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Lỗi chuyển đổi định dạng ảnh'))),
      'image/png'
    );
  });
  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
  canvas.width = 0;
  canvas.height = 0;
  return await pdfDoc.embedPng(pngBytes);
}

function resolvePageDimensions(
  imgWidth: number,
  imgHeight: number,
  options: ImageToPdfOptions,
  marginPt: number
): { pageWidth: number; pageHeight: number } {
  if (options.pageSize === 'fit') {
    const ptW = Math.max(120, Math.round(imgWidth * 0.75));
    const ptH = Math.max(120, Math.round(imgHeight * 0.75));
    return {
      pageWidth: ptW + marginPt * 2,
      pageHeight: ptH + marginPt * 2,
    };
  }

  const base =
    options.pageSize === 'letter'
      ? { w: 612, h: 792 }
      : { w: 595.28, h: 841.89 };

  if (options.orientation === 'landscape') {
    return { pageWidth: base.h, pageHeight: base.w };
  }
  return { pageWidth: base.w, pageHeight: base.h };
}

async function addImagePageToDoc(
  pdfDoc: PDFDocument,
  item: ImageSourceItem,
  options: ImageToPdfOptions
): Promise<void> {
  const embedded = await embedImageSafe(pdfDoc, item);
  const marginPt = MARGIN_POINTS[options.margin];
  const { pageWidth, pageHeight } = resolvePageDimensions(
    embedded.width,
    embedded.height,
    options,
    marginPt
  );

  const page = pdfDoc.addPage([pageWidth, pageHeight]);
  const availW = Math.max(10, pageWidth - marginPt * 2);
  const availH = Math.max(10, pageHeight - marginPt * 2);
  const ratio = Math.min(availW / embedded.width, availH / embedded.height);

  const drawW = embedded.width * ratio;
  const drawH = embedded.height * ratio;
  const x = (pageWidth - drawW) / 2;
  const y = (pageHeight - drawH) / 2;

  page.drawImage(embedded, {
    x,
    y,
    width: drawW,
    height: drawH,
  });
}

export async function convertImagesToPdf(
  items: ImageSourceItem[],
  options: ImageToPdfOptions,
  onProgress: (percent: number, statusText: string) => void
): Promise<ImagePdfOutput[]> {
  if (options.mergeAll) {
    onProgress(8, 'Đang khởi tạo tài liệu PDF...');
    const pdfDoc = await PDFDocument.create();

    for (let i = 0; i < items.length; i++) {
      const pct = Math.min(92, Math.round(12 + ((i + 1) / items.length) * 78));
      onProgress(pct, `Đang chèn ảnh ${i + 1}/${items.length}: ${items[i].fileName}...`);
      await addImagePageToDoc(pdfDoc, items[i], options);
      await new Promise((r) => setTimeout(r, 15));
    }

    onProgress(96, 'Đang đóng gói tệp PDF...');
    const bytes = await pdfDoc.save();
    onProgress(100, 'Tạo tệp PDF hoàn tất!');
    await new Promise((r) => setTimeout(r, 200));

    return [
      {
        id: 'merged-images-pdf',
        name: 'PDF_VIET_PRO_Anh_Sang_PDF.pdf',
        pageCount: items.length,
        size: bytes.byteLength,
        bytes,
      },
    ];
  }

  const outputs: ImagePdfOutput[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const pct = Math.min(94, Math.round(10 + ((i + 1) / items.length) * 84));
    onProgress(pct, `Đang chuyển ảnh ${i + 1}/${items.length} sang PDF...`);

    const pdfDoc = await PDFDocument.create();
    await addImagePageToDoc(pdfDoc, item, options);
    const bytes = await pdfDoc.save();
    const base = item.fileName.replace(/\.[^.]+$/, '') || `Anh_${i + 1}`;

    outputs.push({
      id: `${item.id}-pdf`,
      name: `${base}.pdf`,
      pageCount: 1,
      size: bytes.byteLength,
      bytes,
    });
    await new Promise((r) => setTimeout(r, 15));
  }

  onProgress(100, 'Chuyển đổi hoàn tất!');
  await new Promise((r) => setTimeout(r, 200));
  return outputs;
}

export function downloadImagePdfOutput(file: ImagePdfOutput): void {
  const copy = new Uint8Array(file.bytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  saveAs(blob, file.name);
}

export async function downloadImagePdfOutputsZip(
  files: ImagePdfOutput[],
  zipName = 'PDF_VIET_PRO_Anh_Sang_PDF.zip'
): Promise<void> {
  const zip = new JSZip();
  for (const f of files) {
    zip.file(f.name, f.bytes);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  saveAs(blob, zipName);
}
