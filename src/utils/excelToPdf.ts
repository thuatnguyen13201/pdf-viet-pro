import * as XLSX from 'xlsx';
import { PDFDocument } from 'pdf-lib';

export interface ParsedExcelSheet {
  name: string;
  rows: string[][];
  colCount: number;
  rowCount: number;
}

export interface ExcelPdfExportResult {
  blob: Blob;
  pageCount: number;
}

export function parseExcelFile(arrayBuffer: ArrayBuffer): ParsedExcelSheet[] {
  const workbook = XLSX.read(arrayBuffer, { type: 'array' });
  const sheets: ParsedExcelSheet[] = [];

  for (const name of workbook.SheetNames) {
    const worksheet = workbook.Sheets[name];
    if (!worksheet) continue;
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      raw: false,
      defval: '',
    });

    const trimmedRows = rawRows
      .map((row) => row.map((cell) => String(cell ?? '').trim()))
      .filter((row) => row.some((cell) => cell.length > 0));

    if (trimmedRows.length === 0) continue;

    // Trim completely empty leading/trailing columns
    let minCol = Infinity;
    let maxCol = -1;
    for (const row of trimmedRows) {
      for (let c = 0; c < row.length; c++) {
        if (row[c].length > 0) {
          if (c < minCol) minCol = c;
          if (c > maxCol) maxCol = c;
        }
      }
    }

    if (maxCol < minCol) continue;

    const colCount = maxCol - minCol + 1;
    const normalizedRows = trimmedRows.map((row) => {
      const sliced: string[] = [];
      for (let c = minCol; c <= maxCol; c++) {
        sliced.push(row[c] ?? '');
      }
      return sliced;
    });

    sheets.push({
      name,
      rows: normalizedRows,
      colCount,
      rowCount: normalizedRows.length,
    });
  }

  if (sheets.length === 0) {
    throw new Error('Không tìm thấy dữ liệu bảng tính hợp lệ trong tệp.');
  }

  return sheets;
}

export function generateSampleExcelBytes(): {
  fileName: string;
  bytes: Uint8Array;
} {
  const wb = XLSX.utils.book_new();

  const sheet1Data = [
    [
      'STT',
      'Mã SP',
      'Tên sản phẩm / Dịch vụ',
      'Số lượng',
      'Đơn giá (VNĐ)',
      'Thành tiền (VNĐ)',
    ],
    [1, 'PDF-01', 'Gói PDF VIỆT PRO Doanh Nghiệp', 12, '1.200.000', '14.400.000'],
    [2, 'PDF-02', 'Module Chuyển đổi Office Tự động', 8, '950.000', '7.600.000'],
    [3, 'PDF-03', 'Giải pháp Lưu trữ Chuẩn PDF/A', 5, '1.500.000', '7.500.000'],
    [4, 'PDF-04', 'Dịch vụ Tích hợp Ký số & Bảo mật', 4, '2.100.000', '8.400.000'],
    [5, 'PDF-05', 'Hỗ trợ Kỹ thuật & Bảo trì 24/7', 12, '450.000', '5.400.000'],
    ['', '', 'TỔNG CỘNG DOANH THU', 41, '', '43.300.000'],
  ];

  const sheet2Data = [
    ['Quý', 'Phòng ban', 'Ngân sách dự kiến', 'Thực chi', 'Tỷ lệ hoàn thành'],
    ['Quý 1/2026', 'Công nghệ & Sản phẩm', '120.000.000 đ', '114.500.000 đ', '95.4%'],
    ['Quý 2/2026', 'Vận hành & CSKH', '85.000.000 đ', '82.100.000 đ', '96.6%'],
    ['Quý 3/2026', 'Marketing & Tăng trưởng', '95.000.000 đ', '91.000.000 đ', '95.8%'],
  ];

  const ws1 = XLSX.utils.aoa_to_sheet(sheet1Data);
  const ws2 = XLSX.utils.aoa_to_sheet(sheet2Data);
  XLSX.utils.book_append_sheet(wb, ws1, 'Doanh thu 2026');
  XLSX.utils.book_append_sheet(wb, ws2, 'Ngân sách Quý');

  const ab = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return {
    fileName: 'Bao_Cao_Bang_Tinh_Mau_PDF_VIET_PRO.xlsx',
    bytes: new Uint8Array(ab),
  };
}

function wrapCellText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxTextWidth: number
): string[] {
  if (!text) return [''];
  const safeWidth = Math.max(24, maxTextWidth);
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= safeWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          current = '';
        }
        if (ctx.measureText(word).width <= safeWidth) {
          current = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > safeWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

function computeColumnLayout(
  ctx: CanvasRenderingContext2D,
  sheet: ParsedExcelSheet,
  contentWidth: number,
  fitWidth: boolean
): { colWidths: number[]; fontSize: number } {
  const cols = Math.max(1, sheet.colCount);
  let fontSize = cols > 9 ? 16 : cols > 6 ? 19 : 22;
  if (fitWidth && cols > 12) fontSize = 14;

  const fontStack = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
  ctx.font = `700 ${fontSize}px ${fontStack}`;

  const sampleRows = sheet.rows.slice(0, 50);
  const desired = new Array<number>(cols).fill(72);

  for (let r = 0; r < sampleRows.length; r++) {
    ctx.font = `${r === 0 ? '700' : '400'} ${fontSize}px ${fontStack}`;
    const row = sampleRows[r];
    for (let c = 0; c < cols; c++) {
      const text = row[c] ?? '';
      const measured = Math.min(460, ctx.measureText(text).width + 32);
      if (measured > desired[c]) desired[c] = measured;
    }
  }

  const totalDesired = desired.reduce((a, b) => a + b, 0);
  const minColW = Math.min(68, Math.floor(contentWidth / cols));

  if (totalDesired <= contentWidth) {
    const extra = contentWidth - totalDesired;
    const colWidths = desired.map(
      (w) => w + (w / Math.max(1, totalDesired)) * extra
    );
    return { colWidths, fontSize };
  }

  const scaleRatio = contentWidth / totalDesired;
  if (!fitWidth && scaleRatio < 0.72) {
    fontSize = Math.max(13, Math.round(fontSize * 0.8));
  } else if (fitWidth && scaleRatio < 0.78) {
    fontSize = Math.max(13, Math.round(fontSize * Math.max(0.7, scaleRatio)));
  }

  const rawWidths = desired.map((w) => Math.max(minColW, w * scaleRatio));
  const rawSum = rawWidths.reduce((a, b) => a + b, 0);
  const colWidths = rawWidths.map((w) => (w / rawSum) * contentWidth);

  return { colWidths, fontSize };
}

export async function exportExcelSheetsToPdfBlob(
  sheets: ParsedExcelSheet[],
  options: {
    orientation: 'portrait' | 'landscape';
    pageSize: 'a4' | 'letter';
    fitWidth: boolean;
    showGridlines: boolean;
  },
  onProgress?: (percent: number, statusText: string) => void
): Promise<ExcelPdfExportResult> {
  onProgress?.(6, 'Đang chuẩn bị phông chữ và bố cục trang...');

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Continue with fallback fonts
    }
  }

  const basePt =
    options.pageSize === 'letter'
      ? { w: 612, h: 792 }
      : { w: 595.28, h: 841.89 };

  const pagePtW = options.orientation === 'landscape' ? basePt.h : basePt.w;
  const pagePtH = options.orientation === 'landscape' ? basePt.w : basePt.h;

  const canvasScale = 2;
  const canvasW = Math.round(pagePtW * canvasScale);
  const canvasH = Math.round(pagePtH * canvasScale);

  const marginX = 64;
  const marginTop = 64;
  const marginBottom = 72;
  const contentWidth = canvasW - marginX * 2;
  const fontStack = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setCreator('PDF VIỆT PRO');
  pdfDoc.setProducer('PDF VIỆT PRO');

  const totalRowsAllSheets = sheets.reduce((acc, s) => acc + s.rows.length, 0);
  let processedRows = 0;
  let globalPageCount = 0;

  const flushCanvasToPdf = async (canvas: HTMLCanvasElement) => {
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) =>
          b ? resolve(b) : reject(new Error('Không thể xuất ảnh trang bảng tính')),
        'image/jpeg',
        0.92
      );
    });
    const jpgBytes = new Uint8Array(await blob.arrayBuffer());
    const embedded = await pdfDoc.embedJpg(jpgBytes);
    const pdfPage = pdfDoc.addPage([pagePtW, pagePtH]);
    pdfPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: pagePtW,
      height: pagePtH,
    });
    canvas.width = 0;
    canvas.height = 0;
  };

  for (let sIdx = 0; sIdx < sheets.length; sIdx++) {
    const sheet = sheets[sIdx];
    if (sheet.rows.length === 0) continue;

    const measureCanvas = document.createElement('canvas');
    const measureCtx = measureCanvas.getContext('2d');
    if (!measureCtx) {
      throw new Error('Không thể khởi tạo Canvas vẽ bảng tính');
    }

    const { colWidths, fontSize } = computeColumnLayout(
      measureCtx,
      sheet,
      contentWidth,
      options.fitWidth
    );
    const lineHeight = Math.round(fontSize * 1.38);
    const padX = 14;
    const padY = 11;

    const preparedRows = sheet.rows.map((row, rIdx) => {
      measureCtx.font = `${rIdx === 0 ? '700' : '400'} ${fontSize}px ${fontStack}`;
      const cellLines = colWidths.map((colW, cIdx) =>
        wrapCellText(measureCtx, row[cIdx] ?? '', colW - padX * 2)
      );
      const maxLines = cellLines.reduce((m, l) => Math.max(m, l.length), 1);
      const height = Math.max(fontSize + padY * 2, maxLines * lineHeight + padY * 2);
      return { cellLines, height, isHeader: rIdx === 0 };
    });

    measureCanvas.width = 0;
    measureCanvas.height = 0;

    let sheetPageIndex = 0;

    const createSheetPageCanvas = (isContinuation: boolean) => {
      globalPageCount += 1;
      sheetPageIndex += 1;

      const canvas = document.createElement('canvas');
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Không thể khởi tạo Canvas trang PDF');

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvasW, canvasH);

      ctx.fillStyle = '#059669';
      ctx.fillRect(0, 0, canvasW, 10);

      ctx.fillStyle = '#059669';
      ctx.font = `800 26px ${fontStack}`;
      ctx.textBaseline = 'top';
      const bannerTitle = isContinuation
        ? `${sheet.name} (tiếp theo)`
        : sheet.name;
      ctx.fillText(bannerTitle, marginX, marginTop);

      ctx.fillStyle = '#64748B';
      ctx.font = `500 17px ${fontStack}`;
      ctx.textAlign = 'right';
      ctx.fillText(
        `${sheet.rowCount} hàng × ${sheet.colCount} cột`,
        canvasW - marginX,
        marginTop + 6
      );
      ctx.textAlign = 'left';

      ctx.strokeStyle = '#A7F3D0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(marginX, marginTop + 42);
      ctx.lineTo(canvasW - marginX, marginTop + 42);
      ctx.stroke();

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(marginX, canvasH - marginBottom + 16);
      ctx.lineTo(canvasW - marginX, canvasH - marginBottom + 16);
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.font = `600 16px ${fontStack}`;
      ctx.fillText(
        `PDF VIỆT PRO • Sheet: ${sheet.name}`,
        marginX,
        canvasH - marginBottom + 28
      );
      ctx.textAlign = 'right';
      ctx.fillText(
        `Trang ${globalPageCount}`,
        canvasW - marginX,
        canvasH - marginBottom + 28
      );
      ctx.textAlign = 'left';

      return { canvas, ctx, startY: marginTop + 60 };
    };

    const drawTableRow = (
      ctx: CanvasRenderingContext2D,
      y: number,
      preparedRow: (typeof preparedRows)[number],
      dataRowOrder: number
    ) => {
      const { cellLines, height, isHeader } = preparedRow;

      let x = marginX;
      for (let c = 0; c < colWidths.length; c++) {
        const w = colWidths[c];

        if (isHeader) {
          ctx.fillStyle = '#ECFDF5';
        } else if (dataRowOrder % 2 === 1) {
          ctx.fillStyle = '#F8FAFC';
        } else {
          ctx.fillStyle = '#FFFFFF';
        }
        ctx.fillRect(x, y, w, height);

        if (options.showGridlines || isHeader) {
          ctx.strokeStyle = isHeader ? '#A7F3D0' : '#CBD5E1';
          ctx.lineWidth = 1.25;
          ctx.strokeRect(x, y, w, height);
        }

        ctx.fillStyle = isHeader ? '#065F46' : '#0F172A';
        ctx.font = `${isHeader ? '700' : '400'} ${fontSize}px ${fontStack}`;
        ctx.textBaseline = 'top';

        const lines = cellLines[c];
        for (let lIdx = 0; lIdx < lines.length; lIdx++) {
          ctx.fillText(lines[lIdx], x + padX, y + padY + lIdx * lineHeight);
        }

        x += w;
      }

      return y + height;
    };

    let current = createSheetPageCanvas(false);
    let cursorY = current.startY;
    const headerRow = preparedRows[0];
    let rowsDrawnOnPage = 0;

    for (let rIdx = 0; rIdx < preparedRows.length; rIdx++) {
      const row = preparedRows[rIdx];
      const maxBottom = canvasH - marginBottom;

      if (cursorY + row.height > maxBottom && rowsDrawnOnPage > 0) {
        await flushCanvasToPdf(current.canvas);
        await new Promise((r) => setTimeout(r, 12));

        current = createSheetPageCanvas(true);
        cursorY = current.startY;
        rowsDrawnOnPage = 0;

        if (rIdx > 0 && cursorY + headerRow.height <= maxBottom) {
          cursorY = drawTableRow(current.ctx, cursorY, headerRow, 0);
          rowsDrawnOnPage += 1;
        }
      }

      cursorY = drawTableRow(current.ctx, cursorY, row, rIdx);
      rowsDrawnOnPage += 1;
      processedRows += 1;

      if (processedRows % 15 === 0 || processedRows === totalRowsAllSheets) {
        const pct = Math.min(
          94,
          Math.round(12 + (processedRows / Math.max(1, totalRowsAllSheets)) * 80)
        );
        onProgress?.(
          pct,
          `Đang tạo trang ${globalPageCount} (Sheet "${sheet.name}" - ${sheetPageIndex})...`
        );
      }
    }

    await flushCanvasToPdf(current.canvas);
    await new Promise((r) => setTimeout(r, 12));
  }

  onProgress?.(97, 'Đang đóng gói tệp PDF hoàn chỉnh...');
  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  onProgress?.(100, 'Chuyển Excel sang PDF hoàn tất!');
  await new Promise((r) => setTimeout(r, 180));

  return {
    blob: new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' }),
    pageCount: globalPageCount,
  };
}
