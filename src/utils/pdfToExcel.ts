import * as XLSX from 'xlsx';
import { loadPdfProxy } from './pdfRenderer';

export interface ExtractedSheetTable {
  pageNumber: number;
  sheetName: string;
  rows: string[][];
  colCount: number;
}

interface PositionedCellToken {
  str: string;
  x: number;
  y: number;
  height: number;
}

function reconstructTableRowsFromItems(items: PositionedCellToken[]): {
  rows: string[][];
  colCount: number;
} {
  const clean = items.filter((it) => it.str.trim().length > 0);
  if (clean.length === 0) return { rows: [], colCount: 0 };

  // Group into horizontal rows by Y coordinate
  const lineGroups: Array<{ y: number; tokens: PositionedCellToken[] }> = [];
  const sortedByY = [...clean].sort((a, b) => b.y - a.y);

  for (const item of sortedByY) {
    const tol = Math.max(4, item.height * 0.55);
    const group = lineGroups.find((g) => Math.abs(g.y - item.y) <= tol);
    if (group) {
      group.tokens.push(item);
    } else {
      lineGroups.push({ y: item.y, tokens: [item] });
    }
  }

  lineGroups.sort((a, b) => b.y - a.y);

  // Merge tokens that are very close horizontally on the same row into one cell token
  const mergedRowTokens = lineGroups.map((group) => {
    const sorted = [...group.tokens].sort((a, b) => a.x - b.x);
    const cells: Array<{ x: number; text: string }> = [];
    for (const tok of sorted) {
      const prev = cells[cells.length - 1];
      // If gap is small (< 14pt), concatenate into same cell
      if (prev && tok.x - prev.x < Math.max(14, prev.text.length * 4.5 + 10)) {
        prev.text = `${prev.text} ${tok.str.trim()}`.trim();
      } else {
        cells.push({ x: tok.x, text: tok.str.trim() });
      }
    }
    return cells;
  });

  // Cluster column X anchors across all rows
  const allX = mergedRowTokens
    .flatMap((row) => row.map((c) => c.x))
    .sort((a, b) => a - b);

  const anchors: number[] = [];
  for (const x of allX) {
    const last = anchors[anchors.length - 1];
    if (last === undefined || Math.abs(x - last) > 28) {
      anchors.push(x);
    }
  }

  const colCount = Math.max(1, anchors.length);
  const rows: string[][] = mergedRowTokens.map((rowCells) => {
    const rowArr = new Array<string>(colCount).fill('');
    for (const cell of rowCells) {
      let bestCol = 0;
      let bestDist = Infinity;
      for (let c = 0; c < anchors.length; c++) {
        const d = Math.abs(cell.x - anchors[c]);
        if (d < bestDist) {
          bestDist = d;
          bestCol = c;
        }
      }
      rowArr[bestCol] = rowArr[bestCol]
        ? `${rowArr[bestCol]} ${cell.text}`
        : cell.text;
    }
    return rowArr;
  });

  return { rows, colCount };
}

export async function extractTablesFromPdf(
  sourceBytes: Uint8Array,
  onProgress?: (percent: number, statusText: string) => void
): Promise<ExtractedSheetTable[]> {
  onProgress?.(10, 'Đang phân tích cấu trúc hàng & cột từ PDF...');
  const proxy = await loadPdfProxy(sourceBytes);
  const tables: ExtractedSheetTable[] = [];

  try {
    const total = proxy.numPages;
    for (let pageNum = 1; pageNum <= total; pageNum++) {
      onProgress?.(
        Math.min(92, Math.round(15 + (pageNum / total) * 75)),
        `Đang trích xuất bảng trang ${pageNum}/${total}...`
      );
      const page = await proxy.getPage(pageNum);
      const textContent = await page.getTextContent();

      const positioned: PositionedCellToken[] = [];
      for (const raw of textContent.items) {
        if ('str' in raw && typeof raw.str === 'string') {
          const transform = raw.transform;
          positioned.push({
            str: raw.str,
            x: Array.isArray(transform) ? Number(transform[4] ?? 0) : 0,
            y: Array.isArray(transform) ? Number(transform[5] ?? 0) : 0,
            height:
              typeof raw.height === 'number' && raw.height > 0
                ? raw.height
                : 11,
          });
        }
      }

      const { rows, colCount } = reconstructTableRowsFromItems(positioned);
      tables.push({
        pageNumber: pageNum,
        sheetName: `Trang_${pageNum}`,
        rows,
        colCount,
      });
    }

    onProgress?.(100, 'Phân tích bảng tính hoàn tất!');
    return tables;
  } finally {
    await proxy.destroy().catch(() => {});
  }
}

export function buildExcelBlobFromTables(
  tables: ExtractedSheetTable[],
  options: { mergeIntoOneSheet: boolean }
): Blob {
  const wb = XLSX.utils.book_new();

  if (options.mergeIntoOneSheet) {
    const combinedRows: string[][] = [];
    tables.forEach((t, idx) => {
      if (idx > 0 && combinedRows.length > 0) {
        combinedRows.push([]);
      }
      if (t.rows.length > 0) {
        combinedRows.push(...t.rows);
      } else {
        combinedRows.push([
          `[Trang ${t.pageNumber} không có dữ liệu văn bản chọn được]`,
        ]);
      }
    });

    const ws = XLSX.utils.aoa_to_sheet(combinedRows);
    const maxCols = combinedRows.reduce((m, r) => Math.max(m, r.length), 1);
    ws['!cols'] = Array.from({ length: maxCols }, () => ({ wch: 20 }));
    XLSX.utils.book_append_sheet(wb, ws, 'Du_lieu_PDF');
  } else {
    tables.forEach((t) => {
      const sheetRows =
        t.rows.length > 0
          ? t.rows
          : [[`[Trang ${t.pageNumber} không có dữ liệu văn bản chọn được]`]];
      const ws = XLSX.utils.aoa_to_sheet(sheetRows);
      const cols = Math.max(1, t.colCount);
      ws['!cols'] = Array.from({ length: cols }, () => ({ wch: 20 }));
      XLSX.utils.book_append_sheet(wb, ws, t.sheetName.slice(0, 31));
    });
  }

  const ab = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Blob([ab], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
