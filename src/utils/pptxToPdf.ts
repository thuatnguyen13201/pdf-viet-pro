import JSZip from 'jszip';
import html2pdf from 'html2pdf.js';
import PptxGenJS from 'pptxgenjs';

export interface ParsedSlide {
  slideNumber: number;
  title: string;
  paragraphs: string[];
  images: string[];
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function guessMimeFromName(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

export async function parsePptxFile(
  arrayBuffer: ArrayBuffer
): Promise<ParsedSlide[]> {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const slideEntries = Object.keys(zip.files)
    .map((name) => {
      const m = name.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      return m ? { name, num: Number(m[1]) } : null;
    })
    .filter((x): x is { name: string; num: number } => x !== null)
    .sort((a, b) => a.num - b.num);

  if (slideEntries.length === 0) {
    throw new Error('Không tìm thấy trang slide nào trong tệp .PPTX này.');
  }

  const parser = new DOMParser();
  const slides: ParsedSlide[] = [];

  for (const entry of slideEntries) {
    const xmlText = await zip.files[entry.name].async('text');
    const xmlDoc = parser.parseFromString(xmlText, 'application/xml');

    const spNodes = Array.from(xmlDoc.getElementsByTagNameNS('*', 'sp'));
    let title = '';
    const paragraphs: string[] = [];

    for (const sp of spNodes) {
      const nvPr = sp.getElementsByTagNameNS('*', 'ph')[0];
      const phType = nvPr?.getAttribute('type') ?? '';
      const isTitle = phType === 'title' || phType === 'ctrTitle';

      const pNodes = Array.from(sp.getElementsByTagNameNS('*', 'p'));
      const shapeLines: string[] = [];
      for (const pNode of pNodes) {
        const tNodes = Array.from(pNode.getElementsByTagNameNS('*', 't'));
        const line = tNodes
          .map((t) => t.textContent ?? '')
          .join('')
          .replace(/\s+/g, ' ')
          .trim();
        if (line) shapeLines.push(line);
      }

      if (shapeLines.length === 0) continue;

      if (isTitle && !title) {
        title = shapeLines[0];
        if (shapeLines.length > 1) {
          paragraphs.push(...shapeLines.slice(1));
        }
      } else {
        paragraphs.push(...shapeLines);
      }
    }

    if (!title && paragraphs.length > 0) {
      title = paragraphs.shift() ?? `Slide ${entry.num}`;
    }
    if (!title) {
      title = `Slide ${entry.num}`;
    }

    // Parse slide relationships for embedded media images
    const images: string[] = [];
    const relsPath = `ppt/slides/_rels/slide${entry.num}.xml.rels`;
    const relsFile = zip.files[relsPath];
    if (relsFile) {
      const relsXml = await relsFile.async('text');
      const relsDoc = parser.parseFromString(relsXml, 'application/xml');
      const relNodes = Array.from(relsDoc.getElementsByTagName('Relationship'));
      for (const rel of relNodes) {
        const type = rel.getAttribute('Type') ?? '';
        const target = rel.getAttribute('Target') ?? '';
        if (type.endsWith('/image') && target) {
          const normalizedPath = target
            .replace(/^(\.\.\/)+/, 'ppt/')
            .replace(/^\//, '');
          const mediaFile =
            zip.files[normalizedPath] ??
            zip.files[`ppt/media/${target.split('/').pop() ?? ''}`];
          if (mediaFile) {
            const base64 = await mediaFile.async('base64');
            const mime = guessMimeFromName(normalizedPath);
            images.push(`data:${mime};base64,${base64}`);
          }
        }
      }
    }

    slides.push({
      slideNumber: entry.num,
      title,
      paragraphs,
      images,
    });
  }

  return slides;
}

export async function generateSamplePptxBytes(): Promise<{
  fileName: string;
  bytes: Uint8Array;
}> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = 'PDF VIỆT PRO — Bài Thuyết Trình Mẫu';

  const specs = [
    {
      title: 'Chiến lược Chuyển đổi Số 2026',
      bullets: [
        'Tối ưu hóa quy trình lưu trữ & ký duyệt tài liệu không giấy tờ',
        'Xử lý dữ liệu trực tiếp trên trình duyệt — Bảo mật 100%',
        'Tích hợp bộ 10 công cụ chuyển đổi PDF chuyên sâu',
      ],
      accent: 'E5322D',
    },
    {
      title: '1. Tổng quan Hiệu suất Vận hành',
      bullets: [
        'Tốc độ xử lý trung bình: 120ms / trang trên thiết bị cá nhân',
        'Giảm 68% thời gian thao tác với hợp đồng và báo cáo',
        'Hỗ trợ đầy đủ Word, Excel, PowerPoint, HTML và Hình ảnh',
      ],
      accent: 'EA580C',
    },
    {
      title: '2. Kiến trúc An toàn Dữ liệu',
      bullets: [
        'Không tải lên máy chủ bên ngoài (Zero-Upload Architecture)',
        'Tài liệu nhạy cảm luôn nằm trọn trong bộ nhớ trình duyệt',
        'Hỗ trợ xuất chuẩn lưu trữ dài hạn ISO 19005 (PDF/A)',
      ],
      accent: '4F46E5',
    },
    {
      title: '3. Kế hoạch Triển khai Tiếp theo',
      bullets: [
        'Giai đoạn 1: Chuẩn hóa quy trình số hóa phòng ban',
        'Giai đoạn 2: Đào tạo nhân sự sử dụng PDF VIỆT PRO',
        'Cảm ơn quý đối tác đã theo dõi bài thuyết trình!',
      ],
      accent: '059669',
    },
  ];

  for (const spec of specs) {
    const slide = pptx.addSlide();
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 10,
      h: 0.18,
      fill: { color: spec.accent },
    });
    slide.addText(spec.title, {
      x: 0.7,
      y: 0.7,
      w: 8.6,
      h: 0.9,
      fontSize: 26,
      bold: true,
      color: '0F172A',
    });
    slide.addText(
      spec.bullets.map((b) => ({ text: b, options: { bullet: true } })),
      {
        x: 0.8,
        y: 1.85,
        w: 8.4,
        h: 3.1,
        fontSize: 16,
        color: '334155',
        paraSpaceAfter: 14,
      }
    );
  }

  const ab = (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer;
  return {
    fileName: 'PDF_VIET_PRO_Trinh_Chieu_Mau.pptx',
    bytes: new Uint8Array(ab),
  };
}

export async function exportSlidesToPdfBlob(
  slides: ParsedSlide[],
  options: { aspect: '16x9' | 'a4'; showSlideNumbers: boolean },
  onProgress?: (percent: number, statusText: string) => void
): Promise<Blob> {
  onProgress?.(25, 'Đang dàn trang các slide PowerPoint...');

  const isWide = options.aspect === '16x9';
  const slideHeightPx = isWide ? 540 : 720;

  const wrapper = document.createElement('div');
  wrapper.style.backgroundColor = '#ffffff';

  const slidesHtml = slides
    .map(
      (s, idx) => `
      <div class="pptx-slide-page" style="${idx < slides.length - 1 ? 'page-break-after: always;' : ''}">
        <div class="pptx-top-bar"></div>
        <div class="pptx-slide-inner">
          <h1 class="pptx-title">${escapeHtml(s.title)}</h1>
          <div class="pptx-body">
            ${s.paragraphs
              .map((p) => `<p class="pptx-para">• ${escapeHtml(p)}</p>`)
              .join('')}
          </div>
          ${
            s.images.length > 0
              ? `<div class="pptx-images">${s.images
                  .slice(0, 3)
                  .map((src) => `<img src="${src}" alt="Slide image" />`)
                  .join('')}</div>`
              : ''
          }
        </div>
        ${
          options.showSlideNumbers
            ? `<div class="pptx-footer">Slide ${s.slideNumber} / ${slides.length} • PDF VIỆT PRO</div>`
            : ''
        }
      </div>
    `
    )
    .join('');

  wrapper.innerHTML = `
    <style data-safe-pdf-style="true">
      .pptx-slide-page {
        position: relative;
        width: 100%;
        min-height: ${slideHeightPx}px;
        background: #ffffff;
        color: #0f172a;
        font-family: "Be Vietnam Pro", "Segoe UI", Arial, sans-serif;
        border: 1px solid #e2e8f0;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }
      .pptx-top-bar { height: 8px; width: 100%; background: #ea580c; }
      .pptx-slide-inner { padding: 34px 40px; flex: 1; }
      .pptx-title { font-size: 24px; font-weight: 800; color: #0f172a; margin: 0 0 18px 0; line-height: 1.3; }
      .pptx-para { font-size: 15px; color: #334155; margin: 0 0 10px 0; line-height: 1.6; }
      .pptx-images { display: flex; gap: 12px; margin-top: 16px; flex-wrap: wrap; }
      .pptx-images img { max-height: 180px; max-width: 48%; border-radius: 8px; border: 1px solid #e2e8f0; }
      .pptx-footer { padding: 12px 40px; border-top: 1px solid #f1f5f9; font-size: 11px; color: #64748b; text-align: right; }
    </style>
    ${slidesHtml}
  `;

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font readiness check failures
    }
  }

  let currentPct = 60;
  onProgress?.(currentPct, 'Đang xuất tệp PDF từ PowerPoint...');
  const ticker = window.setInterval(() => {
    currentPct = Math.min(92, currentPct + 4);
    onProgress?.(currentPct, 'Đang xuất tệp PDF từ PowerPoint...');
  }, 550);

  try {
    const worker = html2pdf()
      .set({
        margin: 8,
        image: { type: 'jpeg', quality: 0.95 },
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
          format: isWide ? [297, 167] : 'a4',
          orientation: isWide ? 'landscape' : 'portrait',
        },
      })
      .from(wrapper);

    const blob = (await worker.outputPdf('blob')) as Blob;
    onProgress?.(100, 'Chuyển PowerPoint sang PDF hoàn tất!');
    await new Promise((r) => setTimeout(r, 180));
    return blob;
  } finally {
    window.clearInterval(ticker);
  }
}
