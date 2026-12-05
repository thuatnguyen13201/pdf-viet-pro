import {
  Document,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  TextRun,
} from 'docx';
import { loadPdfProxy } from './pdfRenderer';

export interface ExtractedPageText {
  pageNumber: number;
  paragraphs: string[];
  wordCount: number;
}

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  height: number;
}

function reconstructPageParagraphs(rawItems: PositionedTextItem[]): string[] {
  const clean = rawItems.filter((it) => it.str.trim().length > 0);
  if (clean.length === 0) return [];

  // Group into horizontal lines by Y coordinate tolerance
  const lines: Array<{ y: number; avgHeight: number; tokens: PositionedTextItem[] }> = [];
  const sortedByY = [...clean].sort((a, b) => b.y - a.y);

  for (const item of sortedByY) {
    const tol = Math.max(4, item.height * 0.45);
    const existing = lines.find((line) => Math.abs(line.y - item.y) <= tol);
    if (existing) {
      existing.tokens.push(item);
    } else {
      lines.push({
        y: item.y,
        avgHeight: item.height || 12,
        tokens: [item],
      });
    }
  }

  lines.sort((a, b) => b.y - a.y);

  const lineStrings = lines.map((line) => {
    line.tokens.sort((a, b) => a.x - b.x);
    return {
      y: line.y,
      avgHeight: line.avgHeight,
      text: line.tokens
        .map((t) => t.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim(),
    };
  });

  // Group consecutive lines into paragraphs based on vertical spacing
  const paragraphs: string[] = [];
  let buffer: string[] = [];

  for (let i = 0; i < lineStrings.length; i++) {
    const curr = lineStrings[i];
    if (!curr.text) continue;

    if (buffer.length === 0) {
      buffer.push(curr.text);
      continue;
    }

    const prev = lineStrings[i - 1];
    const gap = Math.abs(prev.y - curr.y);
    const threshold = Math.max(18, prev.avgHeight * 1.65);

    if (gap > threshold) {
      paragraphs.push(buffer.join(' '));
      buffer = [curr.text];
    } else {
      buffer.push(curr.text);
    }
  }

  if (buffer.length > 0) {
    paragraphs.push(buffer.join(' '));
  }

  return paragraphs;
}

export async function extractPdfTextByPages(
  sourceBytes: Uint8Array,
  onProgress?: (percent: number, statusText: string) => void
): Promise<ExtractedPageText[]> {
  onProgress?.(10, 'Đang phân tích nội dung văn bản từ PDF...');
  const proxy = await loadPdfProxy(sourceBytes);
  const pages: ExtractedPageText[] = [];

  try {
    const total = proxy.numPages;
    for (let pageNum = 1; pageNum <= total; pageNum++) {
      onProgress?.(
        Math.min(92, Math.round(15 + (pageNum / total) * 75)),
        `Đang trích xuất văn bản trang ${pageNum}/${total}...`
      );
      const page = await proxy.getPage(pageNum);
      const textContent = await page.getTextContent();

      const positioned: PositionedTextItem[] = [];
      for (const raw of textContent.items) {
        if ('str' in raw && typeof raw.str === 'string') {
          const transform = raw.transform;
          positioned.push({
            str: raw.str,
            x: Array.isArray(transform) ? Number(transform[4] ?? 0) : 0,
            y: Array.isArray(transform) ? Number(transform[5] ?? 0) : 0,
            height: typeof raw.height === 'number' && raw.height > 0 ? raw.height : 12,
          });
        }
      }

      const paragraphs = reconstructPageParagraphs(positioned);
      const wordCount = paragraphs
        .join(' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean).length;

      pages.push({
        pageNumber: pageNum,
        paragraphs,
        wordCount,
      });
    }
    onProgress?.(100, 'Trích xuất văn bản hoàn tất!');
    return pages;
  } finally {
    await proxy.destroy().catch(() => {});
  }
}

export async function buildDocxFromExtractedPages(
  pages: ExtractedPageText[],
  options: {
    title: string;
    includePageBreaks: boolean;
    includePageHeaders: boolean;
  }
): Promise<Blob> {
  const children: Paragraph[] = [
    new Paragraph({
      text: options.title,
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 240 },
    }),
  ];

  pages.forEach((page, idx) => {
    if (options.includePageHeaders) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `Trang ${page.pageNumber}`,
              bold: true,
              color: 'E5322D',
              size: 22,
            }),
          ],
          spacing: { before: idx === 0 ? 120 : 240, after: 120 },
        })
      );
    }

    if (page.paragraphs.length === 0) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `[Trang ${page.pageNumber} không chứa lớp văn bản có thể chọn (có thể là ảnh scan).]`,
              italics: true,
              color: '64748B',
              size: 20,
            }),
          ],
          spacing: { after: 160 },
        })
      );
    } else {
      page.paragraphs.forEach((para) => {
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: para,
                size: 24,
              }),
            ],
            spacing: { after: 160, line: 300 },
          })
        );
      });
    }

    if (options.includePageBreaks && idx < pages.length - 1) {
      children.push(
        new Paragraph({
          children: [new PageBreak()],
        })
      );
    }
  });

  const doc = new Document({
    creator: 'PDF VIỆT PRO',
    title: options.title,
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  return await Packer.toBlob(doc);
}
