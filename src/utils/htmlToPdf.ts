import html2pdf from 'html2pdf.js';

export const SAMPLE_INVOICE_HTML = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: 'Be Vietnam Pro', Arial, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #ffffff; }
    .invoice-card { border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #f1f5f9; padding-bottom: 18px; margin-bottom: 20px; }
    .brand { font-size: 22px; font-weight: 800; color: #e5322d; }
    .meta { text-align: right; font-size: 13px; color: #475569; }
    h2 { font-size: 16px; margin: 0 0 8px 0; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; margin-top: 18px; font-size: 13px; }
    th { background: #f8fafc; text-align: left; padding: 10px; border-bottom: 2px solid #cbd5e1; color: #0f172a; }
    td { padding: 10px; border-bottom: 1px solid #e2e8f0; color: #334155; }
    .total-box { margin-top: 20px; text-align: right; font-size: 16px; font-weight: 800; color: #e5322d; }
    .note { margin-top: 22px; padding: 12px 16px; background: #fff1f2; border-left: 4px solid #e5322d; font-size: 12px; color: #475569; }
  </style>
</head>
<body>
  <div class="invoice-card">
    <div class="header">
      <div>
        <div class="brand">PDF VIỆT PRO</div>
        <div style="font-size:13px;color:#64748b;margin-top:4px;">Giải pháp Chuyển đổi &amp; Xử lý Tài liệu Số</div>
      </div>
      <div class="meta">
        <div><strong>HÓA ĐƠN DỊCH VỤ #HD-2026-089</strong></div>
        <div>Ngày phát hành: 06/12/2026</div>
      </div>
    </div>

    <h2>Thông tin khách hàng</h2>
    <p style="font-size:13px;color:#334155;margin:0;">Công ty TNHH Công nghệ Số Việt Nam • Quận 1, TP. Hồ Chí Minh</p>

    <table>
      <thead>
        <tr>
          <th>Hạng mục dịch vụ</th>
          <th>Số lượng</th>
          <th>Đơn giá</th>
          <th>Thành tiền</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Gói PDF VIỆT PRO Enterprise (1 năm)</td>
          <td>1</td>
          <td>4.500.000 đ</td>
          <td>4.500.000 đ</td>
        </tr>
        <tr>
          <td>Module Tự động hóa PDF/A &amp; Office</td>
          <td>2</td>
          <td>1.250.000 đ</td>
          <td>2.500.000 đ</td>
        </tr>
      </tbody>
    </table>

    <div class="total-box">Tổng thanh toán: 7.000.000 VNĐ</div>

    <div class="note">
      Hóa đơn điện tử này được tạo trực tiếp từ mã nguồn HTML/CSS bằng công cụ HTML sang PDF của PDF VIỆT PRO.
    </div>
  </div>
</body>
</html>`;

function extractStylesAndBody(rawHtml: string): {
  stylesHtml: string;
  bodyHtml: string;
} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  const styleTags = Array.from(doc.querySelectorAll('style'))
    .map((s) => `<style data-safe-pdf-style="true">${s.textContent ?? ''}</style>`)
    .join('\n');

  const bodyHtml = doc.body?.innerHTML?.trim() || rawHtml;
  return { stylesHtml: styleTags, bodyHtml };
}

export async function exportRawHtmlToPdfBlob(
  rawHtml: string,
  options: {
    pageSize: 'a4' | 'letter';
    orientation: 'portrait' | 'landscape';
    marginMm: number;
  },
  onProgress?: (percent: number, statusText: string) => void
): Promise<Blob> {
  onProgress?.(25, 'Đang phân tích mã nguồn HTML & CSS...');

  const { stylesHtml, bodyHtml } = extractStylesAndBody(rawHtml);

  const wrapper = document.createElement('div');
  wrapper.style.backgroundColor = '#ffffff';
  wrapper.style.color = '#0f172a';
  wrapper.innerHTML = `
    <style data-safe-pdf-style="true">
      .html-export-root { background: #ffffff; color: #0f172a; font-family: "Be Vietnam Pro", Arial, sans-serif; }
    </style>
    ${stylesHtml}
    <div class="html-export-root">${bodyHtml}</div>
  `;

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font readiness check failures
    }
  }

  let currentPct = 60;
  onProgress?.(currentPct, 'Đang chuyển đổi HTML sang tệp PDF...');
  const ticker = window.setInterval(() => {
    currentPct = Math.min(92, currentPct + 4);
    onProgress?.(currentPct, 'Đang chuyển đổi HTML sang tệp PDF...');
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
            clonedDoc
              .querySelectorAll(
                'style:not([data-safe-pdf-style]), link[rel="stylesheet"]:not([href*="fonts.googleapis.com"])'
              )
              .forEach((n: Element) => n.remove());
            clonedDoc.documentElement.style.backgroundColor = '#ffffff';
            clonedDoc.body.style.backgroundColor = '#ffffff';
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
    onProgress?.(100, 'Xuất PDF từ HTML hoàn tất!');
    await new Promise((r) => setTimeout(r, 180));
    return blob;
  } finally {
    window.clearInterval(ticker);
  }
}
