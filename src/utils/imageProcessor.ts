export interface SharpenOptions {
  sharpness: number; // 0..100
  contrast: number; // -20..50
  denoise: number; // 0..100
  upscale2x: boolean;
}

export interface BoldSignatureOptions {
  threshold: number; // 10..90 (higher = removes darker paper shadows)
  boldness: number; // 0..100
  inkColor: 'original' | '#0F4C81' | '#000000' | '#D32F2F' | string;
  autoCrop: boolean;
}

export interface RemoveBgComposeOptions {
  background: 'transparent' | string;
  feather: number; // 0..8
}

export const ACCEPTED_IMAGE_EXTENSIONS = /\.(jpe?g|png|webp)$/i;
export const ACCEPTED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function isValidImageFile(file: File): boolean {
  return (
    ACCEPTED_IMAGE_EXTENSIONS.test(file.name) ||
    ACCEPTED_IMAGE_MIMES.has(file.type)
  );
}

export async function loadImageFromFile(file: File): Promise<{
  img: HTMLImageElement;
  objectUrl: string;
}> {
  if (!isValidImageFile(file)) {
    throw new Error(
      'Định dạng ảnh chưa được hỗ trợ. Vui lòng chọn tệp .JPG, .JPEG, .PNG hoặc .WEBP.'
    );
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageFromUrl(objectUrl);
    return { img, objectUrl };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.naturalWidth < 1 || img.naturalHeight < 1) {
        reject(new Error('Tệp ảnh không hợp lệ hoặc bị hỏng.'));
        return;
      }
      resolve(img);
    };
    img.onerror = () =>
      reject(
        new Error('Không thể giải mã tệp ảnh này. Vui lòng kiểm tra lại tệp.')
      );
    img.src = url;
  });
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) || 0;
    const g = parseInt(clean[1] + clean[1], 16) || 0;
    const b = parseInt(clean[2] + clean[2], 16) || 0;
    return [r, g, b];
  }
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return [r, g, b];
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg',
  quality = 0.92
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Không thể xuất tệp ảnh từ trình duyệt.'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      mimeType === 'image/jpeg' ? quality : undefined
    );
  });
}

/**
 * Sharpen / Unsharp Mask 3x3 Convolution + Selective Denoise + Contrast + Optional 2x Upscale
 */
export function processSharpenImage(
  img: HTMLImageElement,
  options: SharpenOptions,
  maxDimension?: number
): HTMLCanvasElement {
  let targetW = img.naturalWidth * (options.upscale2x ? 2 : 1);
  let targetH = img.naturalHeight * (options.upscale2x ? 2 : 1);

  const hardCap = maxDimension ?? 4096;
  if (targetW > hardCap || targetH > hardCap) {
    const scale = Math.min(hardCap / targetW, hardCap / targetH);
    targetW = Math.max(1, Math.round(targetW * scale));
    targetH = Math.max(1, Math.round(targetH * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const imageData = ctx.getImageData(0, 0, targetW, targetH);
  const src = imageData.data;
  const len = src.length;
  let working = new Uint8ClampedArray(src);

  // 1. Edge-preserving selective denoise (3x3 bilateral-like filter)
  if (options.denoise > 0) {
    const blend = (options.denoise / 100) * 0.85;
    const diffLimit = 18 + (options.denoise / 100) * 32;
    const denoised = new Uint8ClampedArray(len);

    for (let y = 0; y < targetH; y++) {
      for (let x = 0; x < targetW; x++) {
        const idx = (y * targetW + x) * 4;
        if (x === 0 || y === 0 || x === targetW - 1 || y === targetH - 1) {
          denoised[idx] = working[idx];
          denoised[idx + 1] = working[idx + 1];
          denoised[idx + 2] = working[idx + 2];
          denoised[idx + 3] = working[idx + 3];
          continue;
        }

        const r0 = working[idx];
        const g0 = working[idx + 1];
        const b0 = working[idx + 2];
        let sumR = r0;
        let sumG = g0;
        let sumB = b0;
        let count = 1;

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nIdx = ((y + dy) * targetW + (x + dx)) * 4;
            const nr = working[nIdx];
            const ng = working[nIdx + 1];
            const nb = working[nIdx + 2];
            const delta =
              (Math.abs(nr - r0) + Math.abs(ng - g0) + Math.abs(nb - b0)) / 3;
            if (delta <= diffLimit) {
              sumR += nr;
              sumG += ng;
              sumB += nb;
              count += 1;
            }
          }
        }

        const avgR = sumR / count;
        const avgG = sumG / count;
        const avgB = sumB / count;
        denoised[idx] = clampByte(r0 + (avgR - r0) * blend);
        denoised[idx + 1] = clampByte(g0 + (avgG - g0) * blend);
        denoised[idx + 2] = clampByte(b0 + (avgB - b0) * blend);
        denoised[idx + 3] = working[idx + 3];
      }
    }
    working = denoised;
  }

  // 2. Contrast & Clarity curve
  const contrastFactor =
    options.contrast !== 0
      ? (259 * (options.contrast * 1.4 + 255)) /
        (255 * (259 - options.contrast * 1.4))
      : 1;

  // 3. 3x3 Sharpen / Unsharp Mask Convolution Kernel
  const sharpAmount = (options.sharpness / 100) * 2.1;
  const out = imageData.data;

  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const idx = (y * targetW + x) * 4;
      let r = working[idx];
      let g = working[idx + 1];
      let b = working[idx + 2];

      if (
        sharpAmount > 0 &&
        x > 0 &&
        y > 0 &&
        x < targetW - 1 &&
        y < targetH - 1
      ) {
        const top = ((y - 1) * targetW + x) * 4;
        const bottom = ((y + 1) * targetW + x) * 4;
        const left = (y * targetW + (x - 1)) * 4;
        const right = (y * targetW + (x + 1)) * 4;
        const tl = ((y - 1) * targetW + (x - 1)) * 4;
        const tr = ((y - 1) * targetW + (x + 1)) * 4;
        const bl = ((y + 1) * targetW + (x - 1)) * 4;
        const br = ((y + 1) * targetW + (x + 1)) * 4;

        // Weighted 3x3 Gaussian blur reference for unsharp mask
        const blurR =
          (r * 4 +
            (working[top] + working[bottom] + working[left] + working[right]) *
              2 +
            (working[tl] + working[tr] + working[bl] + working[br])) /
          16;
        const blurG =
          (g * 4 +
            (working[top + 1] +
              working[bottom + 1] +
              working[left + 1] +
              working[right + 1]) *
              2 +
            (working[tl + 1] + working[tr + 1] + working[bl + 1] + working[br + 1])) /
          16;
        const blurB =
          (b * 4 +
            (working[top + 2] +
              working[bottom + 2] +
              working[left + 2] +
              working[right + 2]) *
              2 +
            (working[tl + 2] + working[tr + 2] + working[bl + 2] + working[br + 2])) /
          16;

        r = r + (r - blurR) * sharpAmount;
        g = g + (g - blurG) * sharpAmount;
        b = b + (b - blurB) * sharpAmount;
      }

      if (contrastFactor !== 1) {
        r = contrastFactor * (r - 128) + 128;
        g = contrastFactor * (g - 128) + 128;
        b = contrastFactor * (b - 128) + 128;
      }

      out[idx] = clampByte(r);
      out[idx + 1] = clampByte(g);
      out[idx + 2] = clampByte(b);
      out[idx + 3] = working[idx + 3];
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

/**
 * AI Background Removal via @imgly/background-removal (100% browser WASM/ONNX)
 */
export async function removeBackgroundWithAi(
  source: File | Blob | string,
  onProgress: (percent: number, statusText: string) => void
): Promise<Blob> {
  onProgress(6, 'Đang khởi tạo mô hình AI tách nền...');
  const mod = await import('@imgly/background-removal');
  const removeBg = mod.removeBackground;

  const blob = await removeBg(source, {
    model: 'isnet_fp16',
    output: {
      format: 'image/png',
      quality: 1,
    },
    progress: (key: string, current: number, total: number) => {
      const ratio = total > 0 ? Math.min(1, Math.max(0, current / total)) : 0;
      if (key.startsWith('fetch:')) {
        const pct = 10 + Math.round(ratio * 48);
        onProgress(
          pct,
          'Đang tải mô hình AI tách nền (chỉ tải 1 lần đầu)...'
        );
      } else if (key.startsWith('compute:')) {
        const pct = 60 + Math.round(ratio * 35);
        onProgress(pct, 'AI đang phân tích và tách chủ thể khỏi phông nền...');
      }
    },
  });

  onProgress(100, 'Tách nền AI hoàn tất!');
  return blob;
}

/**
 * Composite foreground cutout with feathering and chosen background color
 */
export function composeRemovedBgCanvas(
  foregroundImg: HTMLImageElement,
  options: RemoveBgComposeOptions,
  maxDimension?: number
): HTMLCanvasElement {
  let w = foregroundImg.naturalWidth;
  let h = foregroundImg.naturalHeight;
  if (maxDimension && (w > maxDimension || h > maxDimension)) {
    const scale = Math.min(maxDimension / w, maxDimension / h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }

  const fgCanvas = document.createElement('canvas');
  fgCanvas.width = w;
  fgCanvas.height = h;
  const fgCtx = fgCanvas.getContext('2d', { willReadFrequently: true });
  if (!fgCtx) return fgCanvas;
  fgCtx.drawImage(foregroundImg, 0, 0, w, h);

  if (options.feather > 0) {
    const imgData = fgCtx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const origAlpha = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      origAlpha[i] = data[i * 4 + 3];
    }

    const radius = Math.min(4, Math.max(1, Math.round(options.feather / 2)));
    const strength = Math.min(1, options.feather / 8);

    for (let y = radius; y < h - radius; y++) {
      for (let x = radius; x < w - radius; x++) {
        const p = y * w + x;
        const a0 = origAlpha[p];
        if (a0 === 0) continue;

        let sum = 0;
        let minNeighbor = 255;
        let count = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            const na = origAlpha[(y + dy) * w + (x + dx)];
            sum += na;
            if (na < minNeighbor) minNeighbor = na;
            count += 1;
          }
        }
        // Only smooth near edges (where at least some neighbors have lower alpha)
        if (minNeighbor < 245) {
          const avg = sum / count;
          const nextAlpha = a0 * (1 - strength) + Math.min(a0, avg) * strength;
          data[p * 4 + 3] = clampByte(nextAlpha);
        }
      }
    }
    fgCtx.putImageData(imgData, 0, 0);
  }

  if (options.background === 'transparent') {
    return fgCanvas;
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return fgCanvas;

  outCtx.fillStyle = options.background;
  outCtx.fillRect(0, 0, w, h);
  outCtx.drawImage(fgCanvas, 0, 0);
  return outCanvas;
}

/**
 * Adaptive Local-Illumination Paper Removal + Ink Boldening + Recolor + Auto-Crop
 */
export function processBoldSignature(
  img: HTMLImageElement,
  options: BoldSignatureOptions,
  maxDimension = 2000
): { canvas: HTMLCanvasElement; croppedWidth: number; croppedHeight: number } {
  let w = img.naturalWidth;
  let h = img.naturalHeight;
  if (w > maxDimension || h > maxDimension) {
    const scale = Math.min(maxDimension / w, maxDimension / h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { canvas, croppedWidth: w, croppedHeight: h };

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;
  const pixelCount = w * h;

  // Compute luminance & integral image for fast O(W*H) local paper background estimation
  const luma = new Float32Array(pixelCount);
  const integral = new Float64Array((w + 1) * (h + 1));

  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      luma[y * w + x] = lum;
      rowSum += lum;
      integral[(y + 1) * (w + 1) + (x + 1)] =
        integral[y * (w + 1) + (x + 1)] + rowSum;
    }
  }

  const radius = Math.max(14, Math.round(Math.min(w, h) * 0.06));
  const thresholdNorm = options.threshold / 100; // 0.1..0.9
  // Local delta needed to be treated as ink (lower threshold slider -> easier to keep, higher -> cleaner paper)
  const localCutoff = 6 + thresholdNorm * 38;
  const globalWhiteCutoff = 248 - (1 - thresholdNorm) * 75;
  const gamma = 1 + (options.boldness / 100) * 1.9;

  const alphaMap = new Uint8Array(pixelCount);
  const customRgb =
    options.inkColor !== 'original' ? parseHexRgb(options.inkColor) : null;

  for (let y = 0; y < h; y++) {
    const y1 = Math.max(0, y - radius);
    const y2 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x++) {
      const x1 = Math.max(0, x - radius);
      const x2 = Math.min(w - 1, x + radius);
      const area = (x2 - x1 + 1) * (y2 - y1 + 1);

      const sum =
        integral[(y2 + 1) * (w + 1) + (x2 + 1)] -
        integral[y1 * (w + 1) + (x2 + 1)] -
        integral[(y2 + 1) * (w + 1) + x1] +
        integral[y1 * (w + 1) + x1];

      const localMean = sum / area;
      const p = y * w + x;
      const lum = luma[p];

      // Compare pixel against both local surrounding illumination and global white
      const localDiff = localMean - lum;
      const globalDiff = globalWhiteCutoff - lum;

      // Pixel is paper if it's neither noticeably darker than its neighborhood nor dark globally
      if (localDiff < localCutoff * 0.55 && lum > globalWhiteCutoff * 0.85) {
        alphaMap[p] = 0;
        continue;
      }

      const rawStrength = Math.max(
        (localDiff - localCutoff * 0.4) / Math.max(22, localMean * 0.45),
        globalDiff / Math.max(40, globalWhiteCutoff * 0.65)
      );

      if (rawStrength <= 0) {
        alphaMap[p] = 0;
        continue;
      }

      // Enhance ink density via boldness gamma
      const clamped = Math.min(1, Math.max(0, rawStrength));
      const boosted = 1 - Math.pow(1 - clamped, gamma);
      alphaMap[p] = clampByte(boosted * 255);
    }
  }

  // Morphological stroke thickening when boldness > 35
  const finalAlpha = new Uint8Array(alphaMap);
  if (options.boldness > 35) {
    const dilateBlend = ((options.boldness - 35) / 65) * 0.72;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        const a0 = alphaMap[p];
        const max4 = Math.max(
          alphaMap[p - 1],
          alphaMap[p + 1],
          alphaMap[p - w],
          alphaMap[p + w]
        );
        if (max4 > a0 && max4 > 90) {
          finalAlpha[p] = clampByte(a0 + (max4 - a0) * dilateBlend);
        }
      }
    }
  }

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  const darknessBoost = 1 - (options.boldness / 100) * 0.42;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const idx = p * 4;
      const alpha = finalAlpha[p];

      if (alpha < 12) {
        data[idx + 3] = 0;
        continue;
      }

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (customRgb) {
        data[idx] = customRgb[0];
        data[idx + 1] = customRgb[1];
        data[idx + 2] = customRgb[2];
      } else {
        data[idx] = clampByte(data[idx] * darknessBoost);
        data[idx + 1] = clampByte(data[idx + 1] * darknessBoost);
        data[idx + 2] = clampByte(data[idx + 2] * darknessBoost);
      }
      data[idx + 3] = alpha;
    }
  }

  ctx.putImageData(imageData, 0, 0);

  if (!options.autoCrop || maxX < minX || maxY < minY) {
    return { canvas, croppedWidth: w, croppedHeight: h };
  }

  const pad = 18;
  const cx = Math.max(0, minX - pad);
  const cy = Math.max(0, minY - pad);
  const cw = Math.min(w - cx, maxX - minX + 1 + pad * 2);
  const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2);

  const cropped = document.createElement('canvas');
  cropped.width = Math.max(1, cw);
  cropped.height = Math.max(1, ch);
  const cCtx = cropped.getContext('2d');
  if (cCtx) {
    cCtx.drawImage(canvas, cx, cy, cw, ch, 0, 0, cw, ch);
  }
  return { canvas: cropped, croppedWidth: cw, croppedHeight: ch };
}

/**
 * Sample Generators for Instant 1-Click Testing
 */
export async function generateSampleBlurPhotoFile(): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 920;
  canvas.height = 620;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, 920, 620);

    // Draw slightly soft document card to showcase sharpening clarity
    ctx.save();
    ctx.filter = 'blur(1.4px)';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(60, 50, 800, 520);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 3;
    ctx.strokeRect(60, 50, 800, 520);

    ctx.fillStyle = '#E5322D';
    ctx.fillRect(60, 50, 800, 74);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px "Be Vietnam Pro", sans-serif';
    ctx.fillText('BIÊN BẢN BÀN GIAO TÀI LIỆU SỐ', 96, 98);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 24px "Be Vietnam Pro", sans-serif';
    ctx.fillText('Mã hồ sơ: PDFVP-2026-889', 96, 175);

    ctx.fillStyle = '#334155';
    ctx.font = '19px "Be Vietnam Pro", sans-serif';
    const lines = [
      'Đơn vị bàn giao: Phòng Chuyển đổi số — PDF VIỆT PRO',
      'Nội dung: Ảnh chụp văn bản bị mờ nhẹ do rung tay khi chụp nhanh.',
      'Hãy kéo thanh trượt Trước / Sau để kiểm chứng độ sắc nét chữ!',
      'Số tiền thanh toán: 18.500.000 VNĐ (Đã kiểm tra chứng từ).',
      'Trạng thái xác thực: Hợp lệ theo tiêu chuẩn lưu trữ điện tử.',
    ];
    lines.forEach((line, i) => {
      ctx.fillText(line, 96, 232 + i * 44);
    });

    // Draw sample stamp circle
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(710, 465, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#DC2626';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('ĐÃ DUYỆT', 666, 471);
    ctx.restore();
  }

  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
  return new File([blob], 'Anh_tai_lieu_chup_mo_mau.jpg', {
    type: 'image/jpeg',
  });
}

export async function generateSampleSubjectPhotoFile(): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 760;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich studio gradient background so AI removal looks dramatic
    const bgGrad = ctx.createLinearGradient(0, 0, 760, 760);
    bgGrad.addColorStop(0, '#0F172A');
    bgGrad.addColorStop(0.5, '#1E3A8A');
    bgGrad.addColorStop(1, '#312E81');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 760, 760);

    // Decorative bokeh circles in background
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.arc(140, 160, 90, 0, Math.PI * 2);
    ctx.arc(620, 210, 120, 0, Math.PI * 2);
    ctx.fill();

    // Draw clean Studio Headphones / Product silhouette in center
    ctx.fillStyle = '#E5322D';
    ctx.beginPath();
    ctx.arc(380, 340, 175, Math.PI, 0, false);
    ctx.lineWidth = 42;
    ctx.strokeStyle = '#F8FAFC';
    ctx.stroke();

    // Left & right ear cups
    ctx.fillStyle = '#E5322D';
    ctx.beginPath();
    ctx.roundRect(168, 325, 86, 170, 36);
    ctx.roundRect(506, 325, 86, 170, 36);
    ctx.fill();

    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(210, 345, 42, 130, 18);
    ctx.roundRect(508, 345, 42, 130, 18);
    ctx.fill();

    // Pedestal card
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(250, 550, 260, 72, 20);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 22px "Be Vietnam Pro", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SẢN PHẨM MẪU PRO', 380, 594);
  }

  const blob = await canvasToBlob(canvas, 'image/png');
  return new File([blob], 'San_pham_nen_studio_mau.png', {
    type: 'image/png',
  });
}

export async function generateSamplePaperSignatureFile(): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 460;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Simulate realistic uneven warm-gray photographed paper background
    const paperGrad = ctx.createLinearGradient(0, 0, 900, 460);
    paperGrad.addColorStop(0, '#D4CFC7');
    paperGrad.addColorStop(0.5, '#E4E0D8');
    paperGrad.addColorStop(1, '#BEB8AE');
    ctx.fillStyle = paperGrad;
    ctx.fillRect(0, 0, 900, 460);

    // Subtle paper grain dots
    ctx.fillStyle = 'rgba(100, 95, 88, 0.12)';
    for (let i = 0; i < 650; i++) {
      const px = (i * 137) % 900;
      const py = (i * 293) % 460;
      ctx.fillRect(px, py, 2, 2);
    }

    // Ruled notebook line
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(70, 320);
    ctx.lineTo(830, 320);
    ctx.stroke();

    // Faint blue pen handwritten signature strokes
    ctx.strokeStyle = 'rgba(42, 78, 128, 0.72)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5.5;

    ctx.beginPath();
    ctx.moveTo(190, 265);
    ctx.bezierCurveTo(225, 130, 285, 120, 260, 275);
    ctx.bezierCurveTo(245, 310, 320, 185, 355, 225);
    ctx.bezierCurveTo(380, 255, 425, 165, 470, 215);
    ctx.bezierCurveTo(505, 250, 560, 195, 610, 210);
    ctx.bezierCurveTo(645, 220, 685, 195, 725, 205);
    ctx.stroke();

    // Signature underline flourish
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(225, 300);
    ctx.quadraticCurveTo(460, 275, 705, 292);
    ctx.stroke();
  }

  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
  return new File([blob], 'Chu_ky_tren_giay_nhap_mau.jpg', {
    type: 'image/jpeg',
  });
}
