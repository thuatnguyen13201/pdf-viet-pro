import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export async function loadPdfProxy(
  bytes: Uint8Array
): Promise<pdfjsLib.PDFDocumentProxy> {
  // Always clone bytes before transferring to the pdf.js worker so sourceBytes stays intact for pdf-lib
  const cloned = bytes.slice();
  const loadingTask = pdfjsLib.getDocument({ data: cloned });
  return await loadingTask.promise;
}

export class ThumbnailRenderQueue {
  private pdfDoc: pdfjsLib.PDFDocumentProxy;
  private cache = new Map<number, string>();
  private inFlight = new Map<number, Promise<string>>();
  private queue: Array<{
    pageNumber: number;
    resolve: (url: string) => void;
    reject: (err: unknown) => void;
  }> = [];
  private activeCount = 0;
  private maxConcurrency = 2;
  private destroyed = false;

  constructor(pdfDoc: pdfjsLib.PDFDocumentProxy) {
    this.pdfDoc = pdfDoc;
  }

  getCached(pageNumber: number): string | undefined {
    return this.cache.get(pageNumber);
  }

  requestThumbnail(pageNumber: number): Promise<string> {
    const cached = this.cache.get(pageNumber);
    if (cached) return Promise.resolve(cached);

    const existing = this.inFlight.get(pageNumber);
    if (existing) return existing;

    const promise = new Promise<string>((resolve, reject) => {
      if (this.destroyed) {
        reject(new Error('Render queue destroyed'));
        return;
      }
      this.queue.push({ pageNumber, resolve, reject });
      this.pump();
    });

    this.inFlight.set(pageNumber, promise);
    return promise;
  }

  private pump(): void {
    while (this.activeCount < this.maxConcurrency && this.queue.length > 0) {
      if (this.destroyed) return;
      const task = this.queue.shift();
      if (!task) return;

      this.activeCount++;
      this.renderPage(task.pageNumber)
        .then((url) => {
          if (!this.destroyed) {
            this.cache.set(task.pageNumber, url);
          } else {
            URL.revokeObjectURL(url);
          }
          task.resolve(url);
        })
        .catch((err) => {
          task.reject(err);
        })
        .finally(() => {
          this.activeCount--;
          this.inFlight.delete(task.pageNumber);
          if (!this.destroyed) {
            this.pump();
          }
        });
    }
  }

  private async renderPage(pageNumber: number): Promise<string> {
    const page = await this.pdfDoc.getPage(pageNumber);
    const unscaledViewport = page.getViewport({ scale: 1 });
    const targetWidth = 420;
    const scale = Math.min(2, Math.max(0.4, targetWidth / unscaledViewport.width));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Không thể khởi tạo Canvas để hiển thị trang PDF.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
    }).promise;

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Lỗi chuyển đổi ảnh xem trước'))),
        'image/jpeg',
        0.86
      );
    });

    // Free canvas memory promptly for large 50-100+ page documents
    canvas.width = 0;
    canvas.height = 0;

    return URL.createObjectURL(blob);
  }

  destroy(): void {
    this.destroyed = true;
    this.queue.forEach((t) => t.reject(new Error('Render queue destroyed')));
    this.queue = [];
    this.inFlight.clear();
    for (const url of this.cache.values()) {
      URL.revokeObjectURL(url);
    }
    this.cache.clear();
  }
}
