import mammoth from 'mammoth';
import html2pdf from 'html2pdf.js';
import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';

export interface ParsedDocxResult {
  html: string;
  warnings: string[];
  wordCount: number;
}

export async function parseDocxToHtml(
  arrayBuffer: ArrayBuffer
): Promise<ParsedDocxResult> {
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const temp = document.createElement('div');
  temp.innerHTML = result.value;
  const plainText = (temp.textContent ?? '').trim();
  const wordCount = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;

  return {
    html: result.value,
    warnings: result.messages.map((m) => m.message),
    wordCount,
  };
}

export async function generateSampleDocxBytes(): Promise<{
  fileName: string;
  bytes: Uint8Array;
}> {
  const doc = new Document({
    creator: 'PDF VIỆT PRO',
    title: 'Đề xuất Dự án Chuyển đổi Số 2026',
    sections: [
      {
        children: [
          new Paragraph({
            text: 'ĐỀ XUẤT TRIỂN KHAI HỆ THỐNG SỐ HÓA TÀI LIỆU 2026',
            heading: HeadingLevel.HEADING_1,
            spacing: { after: 200 },
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: 'Tài liệu mẫu (.DOCX) được tạo tự động bởi PDF VIỆT PRO để kiểm tra khả năng chuyển đổi sang PDF với định dạng rõ ràng và tiếng Việt chuẩn Unicode.',
                size: 24,
              }),
            ],
            spacing: { after: 220, line: 320 },
          }),
          new Paragraph({
            text: '1. Mục tiêu trọng tâm',
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 120, after: 120 },
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: '• Rút ngắn 70% thời gian xử lý văn bản hành chính nội bộ.\n',
                size: 22,
              }),
            ],
            spacing: { after: 80 },
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: '• Đảm bảo an toàn dữ liệu tuyệt đối khi thao tác trực tiếp trên trình duyệt.\n',
                size: 22,
              }),
            ],
            spacing: { after: 80 },
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: '• Chuẩn hóa lưu trữ hợp đồng, báo cáo tài chính và phụ lục kỹ thuật dưới định dạng PDF.',
                size: 22,
              }),
            ],
            spacing: { after: 220 },
          }),
          new Paragraph({
            text: '2. Kế hoạch thực hiện theo giai đoạn',
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 120, after: 140 },
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    children: [
                      new Paragraph({
                        children: [new TextRun({ text: 'Giai đoạn', bold: true })],
                      }),
                    ],
                  }),
                  new TableCell({
                    children: [
                      new Paragraph({
                        children: [new TextRun({ text: 'Nội dung công việc', bold: true })],
                      }),
                    ],
                  }),
                  new TableCell({
                    children: [
                      new Paragraph({
                        children: [new TextRun({ text: 'Trạng thái', bold: true })],
                      }),
                    ],
                  }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Quý I / 2026')] }),
                  new TableCell({
                    children: [new Paragraph('Triển khai Cắt, Gộp & Tổ chức trang PDF')],
                  }),
                  new TableCell({ children: [new Paragraph('Hoàn thành')] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Quý II / 2026')] }),
                  new TableCell({
                    children: [new Paragraph('Tích hợp chuyển đổi Word, Ảnh & Nén thông minh')],
                  }),
                  new TableCell({ children: [new Paragraph('Đang vận hành')] }),
                ],
              }),
            ],
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: 'Ghi chú: Bạn có thể thay đổi khổ giấy A4/Letter, hướng dọc/ngang hoặc lề trang ở thanh công cụ bên phải trước khi xuất file PDF.',
                italics: true,
                size: 20,
                color: '475569',
              }),
            ],
            spacing: { before: 260 },
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return {
    fileName: 'Mau_De_Xuat_Du_An_PDF_VIET_PRO.docx',
    bytes,
  };
}

export async function exportHtmlToPdfBlob(
  htmlContent: string,
  options: {
    pageSize: 'a4' | 'letter';
    orientation: 'portrait' | 'landscape';
    marginMm: number;
  },
  onProgress?: (percent: number, statusText: string) => void
): Promise<Blob> {
  onProgress?.(20, 'Đang dàn trang tài liệu Word sang PDF...');

  const wrapper = document.createElement('div');
  wrapper.setAttribute('data-word-export', 'true');
  wrapper.style.backgroundColor = '#ffffff';
  wrapper.style.color = '#1e293b';
  wrapper.style.fontFamily = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
  wrapper.style.fontSize = '14px';
  wrapper.style.lineHeight = '1.65';

  // Pure hex/rgb stylesheet inside exported container (no Tailwind oklch rules)
  wrapper.innerHTML = `
    <style data-safe-pdf-style="true">
      .pdf-doc-body { background: #ffffff; color: #1e293b; font-family: "Be Vietnam Pro", "Segoe UI", Arial, sans-serif; }
      .pdf-doc-body h1 { font-size: 22px; font-weight: 800; color: #0f172a; margin: 0 0 14px 0; line-height: 1.3; }
      .pdf-doc-body h2 { font-size: 17px; font-weight: 700; color: #0f172a; margin: 18px 0 10px 0; line-height: 1.35; }
      .pdf-doc-body h3 { font-size: 15px; font-weight: 700; color: #1e293b; margin: 14px 0 8px 0; }
      .pdf-doc-body p { margin: 0 0 10px 0; color: #334155; }
      .pdf-doc-body ul, .pdf-doc-body ol { margin: 0 0 12px 22px; padding: 0; color: #334155; }
      .pdf-doc-body li { margin-bottom: 4px; }
      .pdf-doc-body table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
      .pdf-doc-body th, .pdf-doc-body td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; color: #1e293b; background-color: #ffffff; }
      .pdf-doc-body tr:first-child td, .pdf-doc-body th { background-color: #f8fafc; font-weight: 700; color: #0f172a; }
      .pdf-doc-body img { max-width: 100%; height: auto; }
      .pdf-doc-body blockquote { border-left: 3px solid #e5322d; margin: 12px 0; padding: 4px 12px; color: #475569; background: #fff1f2; }
    </style>
    <div class="pdf-doc-body">${htmlContent}</div>
  `;

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font readiness check failures
    }
  }

  let currentPct = 55;
  onProgress?.(currentPct, 'Đang kết xuất trang PDF độ nét cao...');
  const ticker = window.setInterval(() => {
    currentPct = Math.min(92, currentPct + 4);
    onProgress?.(currentPct, 'Đang kết xuất trang PDF độ nét cao...');
  }, 550);

  try {
    const worker = html2pdf()
      .set({
        margin: options.marginMm,
        image: { type: 'jpeg', quality: 0.96 },
        html2canvas: {
          scale: 2,
          backgroundColor: '#ffffff',
          useCORS: true,
          logging: false,
          onclone: (clonedDoc: globalThis.Document) => {
            // Strip Tailwind v4 stylesheets using oklch() while preserving Google Fonts
            clonedDoc
              .querySelectorAll(
                'style:not([data-safe-pdf-style]), link[rel="stylesheet"]:not([href*="fonts.googleapis.com"])'
              )
              .forEach((node: Element) => node.remove());
            clonedDoc.documentElement.style.backgroundColor = '#ffffff';
            clonedDoc.body.style.backgroundColor = '#ffffff';
            clonedDoc.body.style.color = '#1e293b';
          },
        },
        jsPDF: {
          unit: 'mm',
          format: options.pageSize,
          orientation: options.orientation,
        },
      })
      .from(wrapper);

    const blob = (await worker.outputPdf('blob')) as Blob;
    onProgress?.(100, 'Xuất tệp PDF hoàn tất!');
    await new Promise((r) => setTimeout(r, 180));
    return blob;
  } finally {
    window.clearInterval(ticker);
  }
}
