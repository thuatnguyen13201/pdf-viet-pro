import JSZip from 'jszip';
import { PDFDocument, degrees } from 'pdf-lib';
import type { ResolvedGroup, SplitResultFile } from '../types/pdf';
import { formatPageListSummary } from './pageParser';

function sanitizeFileBase(name: string): string {
  return name.replace(/\.pdf$/i, '').trim() || 'Tai_lieu';
}

function buildOutputFilename(
  baseName: string,
  group: ResolvedGroup,
  index: number,
  totalGroups: number
): string {
  const cleanBase = sanitizeFileBase(baseName);
  if (totalGroups === 1 && group.id.includes('merged')) {
    return `${cleanBase}_Da_Gop.pdf`;
  }
  if (group.pages.length === 1) {
    return `${cleanBase}_Trang_${group.pages[0]}.pdf`;
  }
  const first = group.pages[0];
  const last = group.pages[group.pages.length - 1];
  const isContiguous = group.pages.every(
    (p, idx) => idx === 0 || p === group.pages[idx - 1] + 1
  );
  if (isContiguous) {
    return `${cleanBase}_Phan_${index + 1}_Trang_${first}-${last}.pdf`;
  }
  return `${cleanBase}_Phan_${index + 1}.pdf`;
}

export async function splitPdfDocument(
  sourceBytes: Uint8Array,
  baseName: string,
  groups: ResolvedGroup[],
  rotation: number,
  onProgress: (percent: number, statusText: string) => void
): Promise<SplitResultFile[]> {
  onProgress(8, 'Đang đọc cấu trúc tệp PDF gốc...');
  const srcDoc = await PDFDocument.load(sourceBytes);
  const results: SplitResultFile[] = [];
  const total = groups.length;

  for (let i = 0; i < total; i++) {
    const group = groups[i];
    const pct = Math.min(92, Math.round(12 + ((i + 1) / total) * 78));
    onProgress(
      pct,
      `Đang tạo tệp ${i + 1}/${total} (${formatPageListSummary(group.pages)})...`
    );

    const outDoc = await PDFDocument.create();
    const zeroBasedIndices = group.pages.map((p) => p - 1);
    const copiedPages = await outDoc.copyPages(srcDoc, zeroBasedIndices);

    for (const page of copiedPages) {
      if (rotation !== 0) {
        const currentAngle = page.getRotation().angle;
        page.setRotation(degrees((currentAngle + rotation) % 360));
      }
      outDoc.addPage(page);
    }

    const bytes = await outDoc.save();
    const fileName = buildOutputFilename(baseName, group, i, total);

    results.push({
      id: `${group.id}-${i}`,
      name: fileName,
      pageCount: group.pages.length,
      pageSummary: formatPageListSummary(group.pages),
      size: bytes.byteLength,
      bytes,
    });

    // Yield briefly to keep UI animations smooth on multi-file exports
    await new Promise((resolve) => setTimeout(resolve, 18));
  }

  onProgress(100, 'Hoàn tất xử lý tài liệu!');
  await new Promise((resolve) => setTimeout(resolve, 240));
  return results;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function downloadSingleFile(file: SplitResultFile): void {
  const copy = new Uint8Array(file.bytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  triggerBlobDownload(blob, file.name);
}

export async function downloadAsZip(
  files: SplitResultFile[],
  zipName = 'PDF_VIET_PRO_Da_Cat.zip'
): Promise<void> {
  const zip = new JSZip();
  const usedNames = new Map<string, number>();

  for (const file of files) {
    let uniqueName = file.name;
    const count = usedNames.get(uniqueName) ?? 0;
    if (count > 0) {
      uniqueName = file.name.replace(/\.pdf$/i, `_${count + 1}.pdf`);
    }
    usedNames.set(file.name, count + 1);
    zip.file(uniqueName, file.bytes);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, zipName);
}
