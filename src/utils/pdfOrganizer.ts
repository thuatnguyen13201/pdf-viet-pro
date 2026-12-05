import { PDFDocument, degrees } from 'pdf-lib';
import type * as pdfjsLib from 'pdfjs-dist';
import type { ThumbnailRenderQueue } from './pdfRenderer';

export interface SourcePdfRecord {
  sourceId: string;
  fileName: string;
  fileSize: number;
  totalPages: number;
  bytes: Uint8Array;
  colorIndex: number;
  proxy: pdfjsLib.PDFDocumentProxy;
  renderQueue: ThumbnailRenderQueue;
}

export interface OrganizedPageItem {
  uid: string;
  sourceId: string;
  sourceFileName: string;
  sourceColorIndex: number;
  originalPageNumber: number; // 1-based
  rotation: number; // 0, 90, 180, 270
}

export interface OrganizedPdfResult {
  name: string;
  pageCount: number;
  size: number;
  bytes: Uint8Array;
}

export async function exportOrganizedPdf(
  sources: Map<string, SourcePdfRecord>,
  pages: OrganizedPageItem[],
  onProgress: (percent: number, statusText: string) => void
): Promise<OrganizedPdfResult> {
  onProgress(10, 'Đang tải các tài liệu nguồn...');
  const outDoc = await PDFDocument.create();
  const loadedSourceDocs = new Map<string, PDFDocument>();

  for (const pageItem of pages) {
    if (!loadedSourceDocs.has(pageItem.sourceId)) {
      const record = sources.get(pageItem.sourceId);
      if (record) {
        loadedSourceDocs.set(
          pageItem.sourceId,
          await PDFDocument.load(record.bytes)
        );
      }
    }
  }

  const total = pages.length;
  for (let i = 0; i < total; i++) {
    const item = pages[i];
    const srcDoc = loadedSourceDocs.get(item.sourceId);
    if (!srcDoc) continue;

    if (i % 3 === 0 || i === total - 1) {
      const pct = Math.min(92, Math.round(18 + ((i + 1) / total) * 72));
      onProgress(pct, `Đang xử lý trang ${i + 1}/${total}...`);
    }

    const [copied] = await outDoc.copyPages(srcDoc, [
      item.originalPageNumber - 1,
    ]);
    if (item.rotation !== 0) {
      const existingAngle = copied.getRotation().angle;
      copied.setRotation(degrees((existingAngle + item.rotation) % 360));
    }
    outDoc.addPage(copied);

    if (i % 8 === 0) {
      await new Promise((r) => setTimeout(r, 10));
    }
  }

  onProgress(96, 'Đang xuất tệp PDF mới...');
  const bytes = await outDoc.save();
  onProgress(100, 'Hoàn tất tổ chức trang PDF!');
  await new Promise((r) => setTimeout(r, 200));

  return {
    name: 'PDF_VIET_PRO_Da_Sap_Xep.pdf',
    pageCount: total,
    size: bytes.byteLength,
    bytes,
  };
}
