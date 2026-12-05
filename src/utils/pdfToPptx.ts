import PptxGenJS from 'pptxgenjs';
import { loadPdfProxy } from './pdfRenderer';
import { extractPdfTextByPages } from './pdfToWord';

export type PptxConvertMode = 'visual' | 'editable';
export type PptxAspectRatio = '16x9' | '4x3';

async function renderPageToJpegDataUrl(
  proxy: Awaited<ReturnType<typeof loadPdfProxy>>,
  pageNumber: number
): Promise<{ dataUrl: string; width: number; height: number }> {
  const page = await proxy.getPage(pageNumber);
  const unscaled = page.getViewport({ scale: 1 });
  const scale = Math.min(2.2, Math.max(1.2, 1440 / unscaled.width));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể khởi tạo Canvas render slide');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport }).promise;
  const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
  const w = canvas.width;
  const h = canvas.height;
  canvas.width = 0;
  canvas.height = 0;
  return { dataUrl, width: w, height: h };
}

export async function convertPdfToPptxBlob(
  sourceBytes: Uint8Array,
  title: string,
  options: {
    mode: PptxConvertMode;
    aspect: PptxAspectRatio;
  },
  onProgress: (percent: number, statusText: string) => void
): Promise<Blob> {
  onProgress(8, 'Đang mở tệp PDF để tạo PowerPoint...');
  const proxy = await loadPdfProxy(sourceBytes);
  const extractedPages =
    options.mode === 'editable'
      ? await extractPdfTextByPages(sourceBytes)
      : [];

  try {
    const pptx = new PptxGenJS();
    pptx.layout = options.aspect === '16x9' ? 'LAYOUT_16x9' : 'LAYOUT_4x3';
    pptx.title = title;
    pptx.author = 'PDF VIỆT PRO';

    const slideW = 10;
    const slideH = options.aspect === '16x9' ? 5.625 : 7.5;
    const total = proxy.numPages;

    for (let i = 1; i <= total; i++) {
      const pct = Math.min(92, Math.round(15 + (i / total) * 75));
      onProgress(pct, `Đang chuyển trang ${i}/${total} thành slide PowerPoint...`);

      const slide = pptx.addSlide();
      const pageText = extractedPages[i - 1];

      if (
        options.mode === 'editable' &&
        pageText &&
        pageText.paragraphs.length > 0
      ) {
        const heading = pageText.paragraphs[0];
        const bodyParas = pageText.paragraphs.slice(1);

        slide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0,
          w: slideW,
          h: 0.14,
          fill: { color: 'EA580C' },
        });

        slide.addText(heading, {
          x: 0.6,
          y: 0.45,
          w: slideW - 1.2,
          h: 0.9,
          fontSize: 22,
          bold: true,
          color: '0F172A',
        });

        if (bodyParas.length > 0) {
          slide.addText(bodyParas.join('\n\n'), {
            x: 0.6,
            y: 1.45,
            w: slideW - 1.2,
            h: slideH - 1.9,
            fontSize: 13.5,
            color: '334155',
            valign: 'top',
          });
        }
      } else {
        const rendered = await renderPageToJpegDataUrl(proxy, i);
        const pad = 0.2;
        const maxW = slideW - pad * 2;
        const maxH = slideH - pad * 2;
        const ratio = Math.min(maxW / rendered.width, maxH / rendered.height);
        const drawW = rendered.width * ratio;
        const drawH = rendered.height * ratio;

        slide.addImage({
          data: rendered.dataUrl,
          x: (slideW - drawW) / 2,
          y: (slideH - drawH) / 2,
          w: drawW,
          h: drawH,
        });
      }

      await new Promise((r) => setTimeout(r, 15));
    }

    onProgress(96, 'Đang đóng gói tệp .PPTX...');
    const blob = (await pptx.write({ outputType: 'blob' })) as Blob;
    onProgress(100, 'Chuyển PDF sang PowerPoint hoàn tất!');
    await new Promise((r) => setTimeout(r, 180));
    return blob;
  } finally {
    await proxy.destroy().catch(() => {});
  }
}
