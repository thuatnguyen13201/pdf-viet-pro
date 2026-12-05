import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

interface SamplePageSpec {
  pageNumber: number;
  tag: string;
  title: string;
  subtitle: string;
  accent: string;
  softBg: string;
  highlights: string[];
  chartBars: number[];
}

const SAMPLE_PAGES: SamplePageSpec[] = [
  {
    pageNumber: 1,
    tag: 'TRANG BÌA • BÁO CÁO MẪU',
    title: 'Báo Cáo Tăng Trưởng\nSản Phẩm Số 2026',
    subtitle:
      'Tài liệu mẫu 6 trang do PDF VIỆT PRO tạo tự động để bạn trải nghiệm ngay tính năng cắt, chia khoảng và trích xuất trang.',
    accent: '#E5322D',
    softBg: '#FFF1F2',
    highlights: [
      'Xử lý 100% trực tiếp trên trình duyệt',
      'Giữ nguyên chất lượng văn bản & đồ họa',
      'Thử nghiệm chia khoảng 1-3 và 4-6',
    ],
    chartBars: [45, 68, 82, 95],
  },
  {
    pageNumber: 2,
    tag: 'MỤC LỤC & TÓM TẮT',
    title: 'Tóm Tắt Điều Hành &\nMục Tiêu Chiến Lược',
    subtitle:
      'Tổng hợp các chỉ số trọng tâm về trải nghiệm khách hàng, tốc độ xử lý tài liệu và hiệu suất vận hành quý I–IV.',
    accent: '#4F46E5',
    softBg: '#EEF2FF',
    highlights: [
      'Thời gian phản hồi trung bình dưới 120ms',
      'Tỷ lệ hài lòng người dùng đạt 98.4%',
      'Mở rộng hệ sinh thái công cụ PDF thông minh',
    ],
    chartBars: [60, 74, 79, 92],
  },
  {
    pageNumber: 3,
    tag: 'PHÂN TÍCH TÀI CHÍNH',
    title: 'Phân Tích Doanh Thu\nTheo Quý (Q1 – Q4)',
    subtitle:
      'Tăng trưởng ổn định nhờ tối ưu hóa quy trình chuyển đổi số và tự động hóa xử lý tài liệu doanh nghiệp.',
    accent: '#059669',
    softBg: '#ECFDF5',
    highlights: [
      'Quý 1: +24% tăng trưởng khách hàng mới',
      'Quý 2: +38% lượng tài liệu được xử lý',
      'Quý 4: Đạt mốc 1,2 triệu lượt tách PDF',
    ],
    chartBars: [42, 64, 78, 96],
  },
  {
    pageNumber: 4,
    tag: 'CHỈ SỐ NGƯỜI DÙNG',
    title: 'Biểu Đồ Tăng Trưởng\nNgười Dùng Hoạt Động',
    subtitle:
      'Đánh giá hành vi sử dụng tính năng Tách theo khoảng và Trích xuất trang trên máy tính và thiết bị di động.',
    accent: '#D97706',
    softBg: '#FFFBEB',
    highlights: [
      '64% người dùng thao tác trên màn hình lớn',
      '36% thao tác nhanh qua điện thoại & tablet',
      'Tính năng trích xuất trang tăng 2.3x lượt dùng',
    ],
    chartBars: [52, 61, 85, 90],
  },
  {
    pageNumber: 5,
    tag: 'LỘ TRÌNH PHÁT TRIỂN',
    title: 'Lộ Trình Nâng Cấp\nPDF VIỆT PRO',
    subtitle:
      'Các tính năng tiếp theo đang được hoàn thiện: Gộp PDF siêu tốc, Nén PDF không giảm nét và Chuyển đổi định dạng.',
    accent: '#7C3AED',
    softBg: '#F5F3FF',
    highlights: [
      'Giai đoạn 1: Cắt & Tách PDF chuyên sâu (Đã sẵn sàng)',
      'Giai đoạn 2: Gộp & Sắp xếp lại trang PDF',
      'Giai đoạn 3: Nén thông minh & Chuyển đổi Office',
    ],
    chartBars: [95, 70, 50, 35],
  },
  {
    pageNumber: 6,
    tag: 'PHỤ LỤC & LIÊN HỆ',
    title: 'Phụ Lục Kỹ Thuật &\nBảo Mật Dữ Liệu',
    subtitle:
      'Mọi thao tác đọc, hiển thị ảnh xem trước và cắt tệp PDF đều diễn ra cục bộ ngay trong bộ nhớ trình duyệt của bạn.',
    accent: '#0891B2',
    softBg: '#ECFEFF',
    highlights: [
      'Không tải tệp lên máy chủ bên ngoài',
      'Tự động giải phóng bộ nhớ sau khi đóng tab',
      'Hỗ trợ tải lẻ từng PDF hoặc gộp file ZIP',
    ],
    chartBars: [88, 88, 94, 100],
  },
];

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function renderSamplePageToCanvas(spec: SamplePageSpec): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 794;
  canvas.height = 1123;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Không thể khởi tạo Canvas 2D');
  }

  const fontStack = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';

  // White paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Top accent bar
  ctx.fillStyle = spec.accent;
  ctx.fillRect(0, 0, canvas.width, 16);

  // Subtle decorative header block
  ctx.fillStyle = spec.softBg;
  drawRoundedRect(ctx, 52, 54, 690, 290, 22);
  ctx.fill();

  // Brand header inside card
  ctx.fillStyle = spec.accent;
  drawRoundedRect(ctx, 84, 86, 230, 34, 17);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 13px ${fontStack}`;
  ctx.fillText(spec.tag, 102, 108);

  // Giant page badge in top-right
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, 616, 82, 96, 96, 20);
  ctx.fill();
  ctx.strokeStyle = spec.accent;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = `600 12px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.fillText('TRANG', 664, 110);
  ctx.fillStyle = spec.accent;
  ctx.font = `800 42px ${fontStack}`;
  ctx.fillText(`0${spec.pageNumber}`, 664, 156);
  ctx.textAlign = 'left';

  // Title lines
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 34px ${fontStack}`;
  const titleLines = spec.title.split('\n');
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, 84, 178 + idx * 46);
  });

  // Subtitle wrapped manually
  ctx.fillStyle = '#475569';
  ctx.font = `400 16px ${fontStack}`;
  const words = spec.subtitle.split(' ');
  let line = '';
  let y = 274;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > 590) {
      ctx.fillText(line, 84, y);
      line = word;
      y += 24;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, 84, y);

  // Highlights Section
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 18px ${fontStack}`;
  ctx.fillText('Điểm nổi bật chính', 56, 404);

  spec.highlights.forEach((item, idx) => {
    const cardY = 426 + idx * 74;
    ctx.fillStyle = '#F8FAFC';
    drawRoundedRect(ctx, 56, cardY, 682, 58, 14);
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = spec.accent;
    ctx.beginPath();
    ctx.arc(88, cardY + 29, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 12px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${idx + 1}`, 88, cardY + 33);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#1E293B';
    ctx.font = `500 16px ${fontStack}`;
    ctx.fillText(item, 114, cardY + 35);
  });

  // Visual Chart Block
  ctx.fillStyle = '#F8FAFC';
  drawRoundedRect(ctx, 56, 680, 682, 310, 20);
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = `700 17px ${fontStack}`;
  ctx.fillText('Minh họa dữ liệu trực quan — PDF VIỆT PRO', 88, 722);

  const quarters = ['Q1 / 2026', 'Q2 / 2026', 'Q3 / 2026', 'Q4 / 2026'];
  spec.chartBars.forEach((val, idx) => {
    const barX = 110 + idx * 155;
    const maxH = 165;
    const barH = Math.round((val / 100) * maxH);
    const baseY = 930;

    // Background track
    ctx.fillStyle = '#E2E8F0';
    drawRoundedRect(ctx, barX, baseY - maxH, 76, maxH, 12);
    ctx.fill();

    // Value bar
    ctx.fillStyle = spec.accent;
    ctx.globalAlpha = 0.72 + idx * 0.08;
    drawRoundedRect(ctx, barX, baseY - barH, 76, barH, 12);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = '#0F172A';
    ctx.font = `700 15px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${val}%`, barX + 38, baseY - barH - 10);

    ctx.fillStyle = '#64748B';
    ctx.font = `600 13px ${fontStack}`;
    ctx.fillText(quarters[idx], barX + 38, baseY + 26);
    ctx.textAlign = 'left';
  });

  // Footer
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(56, 1044);
  ctx.lineTo(738, 1044);
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = `600 13px ${fontStack}`;
  ctx.fillText('PDF VIỆT PRO • Tài liệu mẫu tương tác', 56, 1076);
  ctx.textAlign = 'right';
  ctx.fillText(`Trang ${spec.pageNumber} / 6`, 738, 1076);
  ctx.textAlign = 'left';

  return canvas;
}

export async function generateSamplePdfBytes(): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('PDF VIỆT PRO — Tài liệu mẫu 6 trang');
  pdfDoc.setCreator('PDF VIỆT PRO');

  for (const spec of SAMPLE_PAGES) {
    const canvas = renderSamplePageToCanvas(spec);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Không thể tạo ảnh trang mẫu'))),
        'image/png'
      );
    });
    const pngBytes = new Uint8Array(await blob.arrayBuffer());
    const embeddedPng = await pdfDoc.embedPng(pngBytes);
    // Standard A4 in points (595.28 x 841.89)
    const page = pdfDoc.addPage([595.28, 841.89]);
    page.drawImage(embeddedPng, {
      x: 0,
      y: 0,
      width: 595.28,
      height: 841.89,
    });
  }

  return await pdfDoc.save();
}

async function buildSamplePdfFromSpecs(
  title: string,
  specs: SamplePageSpec[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(title);
  pdfDoc.setCreator('PDF VIỆT PRO');

  for (const spec of specs) {
    const canvas = renderSamplePageToCanvas(spec);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Không thể tạo ảnh trang mẫu'))),
        'image/png'
      );
    });
    const pngBytes = new Uint8Array(await blob.arrayBuffer());
    const embeddedPng = await pdfDoc.embedPng(pngBytes);
    const page = pdfDoc.addPage([595.28, 841.89]);
    page.drawImage(embeddedPng, {
      x: 0,
      y: 0,
      width: 595.28,
      height: 841.89,
    });
  }

  return await pdfDoc.save();
}

export async function generateMultipleSamplePdfs(): Promise<
  Array<{ name: string; bytes: Uint8Array }>
> {
  const doc1 = await buildSamplePdfFromSpecs('Hợp đồng Dịch vụ 2026', [
    { ...SAMPLE_PAGES[0], pageNumber: 1, tag: 'HỢP ĐỒNG • TỆP 1', title: 'Hợp Đồng Dịch Vụ\nSố Hóa Tài Liệu 2026' },
    { ...SAMPLE_PAGES[1], pageNumber: 2, tag: 'ĐIỀU KHOẢN • TỆP 1', title: 'Điều Khoản Chung &\nCam Kết Bảo Mật' },
  ]);

  const doc2 = await buildSamplePdfFromSpecs('Báo cáo Tài chính Q1', [
    { ...SAMPLE_PAGES[2], pageNumber: 1, tag: 'TÀI CHÍNH • TỆP 2', title: 'Báo Cáo Tài Chính\nQuý I Năm 2026' },
    { ...SAMPLE_PAGES[3], pageNumber: 2, tag: 'TĂNG TRƯỞNG • TỆP 2', title: 'Phân Tích Dòng Tiền &\nLợi Nhuận Hoạt Động' },
    { ...SAMPLE_PAGES[4], pageNumber: 3, tag: 'KẾ HOẠCH • TỆP 2', title: 'Dự Toán Ngân Sách\nQuý Tiếp Theo' },
  ]);

  const doc3 = await buildSamplePdfFromSpecs('Phụ lục Kỹ thuật', [
    { ...SAMPLE_PAGES[5], pageNumber: 1, tag: 'PHỤ LỤC • TỆP 3', title: 'Phụ Lục Kỹ Thuật &\nTiêu Chuẩn Triển Khai' },
    { ...SAMPLE_PAGES[0], pageNumber: 2, accent: '#0891B2', softBg: '#ECFEFF', tag: 'XÁC NHẬN • TỆP 3', title: 'Biên Bản Bàn Giao &\nChữ Ký Xác Nhận' },
  ]);

  return [
    { name: 'Hop_dong_Dich_vu_2026.pdf', bytes: doc1 },
    { name: 'Bao_cao_Tai_chinh_Q1.pdf', bytes: doc2 },
    { name: 'Phu_luc_Ky_thuat.pdf', bytes: doc3 },
  ];
}

export async function generateTextSamplePdfBytes(): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('PDF VIET PRO - Digital Document Report 2026');
  pdfDoc.setCreator('PDF VIET PRO');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pagesContent = [
    {
      heading: '1. EXECUTIVE SUMMARY - PDF VIET PRO 2026',
      sub: 'Client-side Document Conversion & Processing Architecture',
      paragraphs: [
        'PDF VIET PRO provides high-speed browser-based tools for splitting, merging, organizing, compressing, and converting PDF files without uploading sensitive documents to external servers.',
        'By leveraging pdfjs-dist text extraction and the docx library, multi-page PDF reports can be converted into clean, editable Microsoft Word (.docx) documents directly inside your browser.',
        'Key advantages include zero server latency, complete privacy compliance, and accurate paragraph reconstruction across multi-column or structured reports.',
      ],
    },
    {
      heading: '2. QUARTERLY PERFORMANCE METRICS (Q1 - Q4)',
      sub: 'Operational Benchmarks and Throughput',
      paragraphs: [
        'Quarter 1: Over 240,000 PDF documents processed locally with average response time under 150 milliseconds per page.',
        'Quarter 2: Introduced drag-and-drop page organization, 90-degree rotation, and intelligent JPEG stream compression reducing file sizes by up to 65 percent.',
        'Quarter 3 & 4: Full bi-directional conversion suite supporting PDF to Image (150/300 DPI), Image to PDF, PDF to Word (.docx), and Word to PDF.',
      ],
    },
    {
      heading: '3. SECURITY & DATA PRIVACY APPENDIX',
      sub: 'Zero-Upload Browser Execution Standard',
      paragraphs: [
        'All file parsing, rendering, and serialization happen inside isolated browser memory (WebAssembly and JavaScript workers).',
        'No user document ever leaves the local device. Memory buffers and object URLs are released immediately when switching documents or closing the tab.',
        'For further assistance or enterprise workflows, explore all integrated tools on the PDF VIET PRO homepage.',
      ],
    },
  ];

  pagesContent.forEach((spec, idx) => {
    const page = pdfDoc.addPage([595.28, 841.89]);
    page.drawRectangle({
      x: 0,
      y: 826,
      width: 595.28,
      height: 16,
      color: rgb(0.9, 0.2, 0.18),
    });

    page.drawText('PDF VIET PRO - SAMPLE TEXT DOCUMENT', {
      x: 56,
      y: 785,
      size: 10,
      font: fontBold,
      color: rgb(0.9, 0.2, 0.18),
    });

    page.drawText(spec.heading, {
      x: 56,
      y: 745,
      size: 18,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });

    page.drawText(spec.sub, {
      x: 56,
      y: 720,
      size: 12,
      font: fontRegular,
      color: rgb(0.39, 0.45, 0.55),
    });

    let cursorY = 670;
    for (const para of spec.paragraphs) {
      const words = para.split(' ');
      let line = '';
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (fontRegular.widthOfTextAtSize(test, 11.5) > 480) {
          page.drawText(line, {
            x: 56,
            y: cursorY,
            size: 11.5,
            font: fontRegular,
            color: rgb(0.15, 0.2, 0.28),
          });
          cursorY -= 18;
          line = word;
        } else {
          line = test;
        }
      }
      if (line) {
        page.drawText(line, {
          x: 56,
          y: cursorY,
          size: 11.5,
          font: fontRegular,
          color: rgb(0.15, 0.2, 0.28),
        });
        cursorY -= 18;
      }
      cursorY -= 16;
    }

    page.drawText(`Page ${idx + 1} of ${pagesContent.length}`, {
      x: 56,
      y: 44,
      size: 10,
      font: fontRegular,
      color: rgb(0.45, 0.5, 0.58),
    });
  });

  return await pdfDoc.save();
}

export async function generateTableSamplePdfBytes(): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('PDF VIET PRO - Financial Table Report');
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const tables = [
    {
      title: 'Q1 2026 SALES BREAKDOWN',
      colX: [48, 92, 165, 345, 420, 500],
      rows: [
        ['STT', 'Ma SP', 'Ten San Pham', 'So Luong', 'Don Gia', 'Thanh Tien'],
        ['1', 'SP-01', 'PDF VIET PRO Basic', '25', '500,000', '12,500,000'],
        ['2', 'SP-02', 'PDF VIET PRO Team', '14', '1,200,000', '16,800,000'],
        ['3', 'SP-03', 'Office Suite Add-on', '18', '750,000', '13,500,000'],
        ['4', 'SP-04', 'PDF/A Archival Kit', '9', '1,500,000', '13,500,000'],
        ['5', 'SP-05', 'Enterprise Support', '6', '2,000,000', '12,000,000'],
      ],
    },
    {
      title: 'Q2 2026 OPERATING EXPENSES',
      colX: [48, 120, 290, 410, 500],
      rows: [
        ['Ma', 'Hang Muc Chi Phi', 'Phong Ban', 'Du Toan', 'Thuc Chi'],
        ['CP-01', 'Ha tang Cloud & CDN', 'Engineering', '18,000,000', '16,400,000'],
        ['CP-02', 'Quang cao & SEO', 'Marketing', '22,000,000', '21,150,000'],
        ['CP-03', 'Dao tao & Ho tro', 'Customer Ops', '10,000,000', '9,200,000'],
        ['CP-04', 'Kiem dinh Bao mat', 'Security', '15,000,000', '15,000,000'],
      ],
    },
  ];

  tables.forEach((tbl) => {
    const page = pdfDoc.addPage([595.28, 841.89]);
    page.drawText(tbl.title, {
      x: 48,
      y: 780,
      size: 15,
      font: fontBold,
      color: rgb(0.02, 0.59, 0.41),
    });

    tbl.rows.forEach((row, rIdx) => {
      const y = 735 - rIdx * 30;
      const isHeader = rIdx === 0;
      row.forEach((cell, cIdx) => {
        page.drawText(cell, {
          x: tbl.colX[cIdx] ?? 48 + cIdx * 80,
          y,
          size: isHeader ? 10.5 : 10,
          font: isHeader ? fontBold : fontRegular,
          color: isHeader ? rgb(0.06, 0.09, 0.16) : rgb(0.2, 0.25, 0.33),
        });
      });
    });
  });

  return await pdfDoc.save();
}
