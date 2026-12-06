export interface SharpenOptions {
  strength: number; // 0 .. 100
  contrast: number; // -20 .. 50
  denoise: number; // 0 .. 100
  upscale2x: boolean;
}

export interface SignatureOptions {
  threshold: number; // 80 .. 245 (ngưỡng xóa nền giấy)
  boldness: number; // 0 .. 100 (độ đậm / dày nét mực)
  inkColor: "original" | "#0F4C81" | "#000000" | "#D32F2F";
  autoCrop: boolean;
}

export interface BackgroundComposeOptions {
  background: "transparent" | string;
  feather: number; // 0 .. 8 px làm mượt viền
}

export function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Không thể tải dữ liệu ảnh lên Canvas."));
    img.src = url;
  });
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: "image/png" | "image/jpeg" = "image/png",
  quality = 0.92
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error("Không thể xuất tệp ảnh từ Canvas."));
        else resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

function clampByte(val: number): number {
  return val < 0 ? 0 : val > 255 ? 255 : Math.round(val);
}

/**
 * Làm nét & Khôi phục ảnh thời gian thực bằng Canvas ImageData:
 * - Upscale 2x tùy chọn (giới hạn an toàn tối đa 3600px cạnh dài để trình duyệt mượt)
 * - Khử nhiễu nhẹ (edge-aware blend 3x3)
 * - Unsharp Mask / Sharpen Convolution Kernel (3x3) + Clarity + Contrast
 */
export function processSharpenImage(
  sourceImg: HTMLImageElement,
  options: SharpenOptions
): HTMLCanvasElement {
  const scale = options.upscale2x ? 2 : 1;
  let targetW = sourceImg.naturalWidth * scale;
  let targetH = sourceImg.naturalHeight * scale;
  const maxDim = 3600;
  if (Math.max(targetW, targetH) > maxDim) {
    const ratio = maxDim / Math.max(targetW, targetH);
    targetW = Math.max(1, Math.round(targetW * ratio));
    targetH = Math.max(1, Math.round(targetH * ratio));
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(sourceImg, 0, 0, targetW, targetH);

  const imgData = ctx.getImageData(0, 0, targetW, targetH);
  const src = new Uint8ClampedArray(imgData.data);
  const out = imgData.data;
  const w = targetW;
  const h = targetH;

  // Bước 1: Denoise nhẹ bằng hộp 3x3 trộn trọng số bảo toàn biên
  const base = new Uint8ClampedArray(src.length);
  const denoiseFactor = Math.max(0, Math.min(1, options.denoise / 100));
  if (denoiseFactor > 0.01) {
    for (let y = 0; y < h; y++) {
      const yPrev = y > 0 ? y - 1 : 0;
      const yNext = y < h - 1 ? y + 1 : h - 1;
      for (let x = 0; x < w; x++) {
        const xPrev = x > 0 ? x - 1 : 0;
        const xNext = x < w - 1 ? x + 1 : w - 1;
        const idx = (y * w + x) * 4;
        const cR = src[idx];
        const cG = src[idx + 1];
        const cB = src[idx + 2];

        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let wSum = 0;
        const neighbors = [
          (yPrev * w + xPrev) * 4,
          (yPrev * w + x) * 4,
          (yPrev * w + xNext) * 4,
          (y * w + xPrev) * 4,
          idx,
          (y * w + xNext) * 4,
          (yNext * w + xPrev) * 4,
          (yNext * w + x) * 4,
          (yNext * w + xNext) * 4,
        ];
        for (const nIdx of neighbors) {
          const diff =
            Math.abs(src[nIdx] - cR) +
            Math.abs(src[nIdx + 1] - cG) +
            Math.abs(src[nIdx + 2] - cB);
          // Giữ biên sắc nét nếu chênh lệch màu cao (> 65)
          const weight = diff < 65 ? 1 : 0.15;
          sumR += src[nIdx] * weight;
          sumG += src[nIdx + 1] * weight;
          sumB += src[nIdx + 2] * weight;
          wSum += weight;
        }
        const avgR = sumR / wSum;
        const avgG = sumG / wSum;
        const avgB = sumB / wSum;
        base[idx] = clampByte(cR * (1 - denoiseFactor * 0.75) + avgR * (denoiseFactor * 0.75));
        base[idx + 1] = clampByte(cG * (1 - denoiseFactor * 0.75) + avgG * (denoiseFactor * 0.75));
        base[idx + 2] = clampByte(cB * (1 - denoiseFactor * 0.75) + avgB * (denoiseFactor * 0.75));
        base[idx + 3] = src[idx + 3];
      }
    }
  } else {
    base.set(src);
  }

  // Bước 2: Sharpen Convolution Kernel 3x3 + Contrast + Clarity
  // Kernel: [0, -k, 0; -k, 1+4k, -k; 0, -k, 0]
  const k = (Math.max(0, Math.min(100, options.strength)) / 100) * 1.45;
  const contrastPct = Math.max(-20, Math.min(50, options.contrast));
  const contrastFactor = Math.pow((100 + contrastPct) / 100, 1.35);

  for (let y = 0; y < h; y++) {
    const yPrev = y > 0 ? y - 1 : 0;
    const yNext = y < h - 1 ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const xPrev = x > 0 ? x - 1 : 0;
      const xNext = x < w - 1 ? x + 1 : w - 1;
      const idx = (y * w + x) * 4;

      const top = (yPrev * w + x) * 4;
      const bot = (yNext * w + x) * 4;
      const lft = (y * w + xPrev) * 4;
      const rgt = (y * w + xNext) * 4;

      for (let c = 0; c < 3; c++) {
        const sharpened =
          base[idx + c] * (1 + 4 * k) -
          (base[top + c] + base[bot + c] + base[lft + c] + base[rgt + c]) * k;
        const contrasted = (sharpened - 128) * contrastFactor + 128;
        out[idx + c] = clampByte(contrasted);
      }
      out[idx + 3] = base[idx + 3];
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

/**
 * Ghép nền & làm mượt viền (Feather) sau khi @imgly/background-removal tách nền
 */
export function composeCutoutBackground(
  cutoutImg: HTMLImageElement,
  options: BackgroundComposeOptions
): HTMLCanvasElement {
  const w = cutoutImg.naturalWidth;
  const h = cutoutImg.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;

  // Vẽ chủ thể lên canvas tạm để xử lý làm mượt viền alpha nếu feather > 0
  const fgCanvas = document.createElement("canvas");
  fgCanvas.width = w;
  fgCanvas.height = h;
  const fgCtx = fgCanvas.getContext("2d", { willReadFrequently: true });
  if (!fgCtx) return canvas;
  fgCtx.drawImage(cutoutImg, 0, 0, w, h);

  if (options.feather > 0) {
    const imgData = fgCtx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const alphaCopy = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      alphaCopy[i] = data[i * 4 + 3];
    }
    const radius = Math.min(4, Math.max(1, Math.round(options.feather / 2)));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = alphaCopy[y * w + x];
        // Chỉ làm mềm vùng rìa bán trong suốt / cạnh biên để không làm mờ lõi chủ thể
        if (a > 0 && a < 252) {
          let sum = 0;
          let count = 0;
          for (let dy = -radius; dy <= radius; dy++) {
            const yy = Math.min(h - 1, Math.max(0, y + dy));
            for (let dx = -radius; dx <= radius; dx++) {
              const xx = Math.min(w - 1, Math.max(0, x + dx));
              sum += alphaCopy[yy * w + xx];
              count++;
            }
          }
          const avg = sum / count;
          data[(y * w + x) * 4 + 3] = clampByte(Math.min(a, avg));
        }
      }
    }
    fgCtx.putImageData(imgData, 0, 0);
  }

  if (options.background !== "transparent") {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(fgCanvas, 0, 0);
  return canvas;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return [0, 0, 0];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/**
 * Làm đậm & Tách nền Chữ ký trên giấy:
 * - Adaptive Threshold & Levels lọc bỏ hoàn toàn nền giấy xám/vàng -> Alpha = 0
 * - Gamma + morphological dilation làm đậm nét mực
 * - Tùy chọn đổi màu mực (#0F4C81, #000000, #D32F2F) & Auto-Crop gọn lề
 */
export function processSignatureImage(
  sourceImg: HTMLImageElement,
  options: SignatureOptions
): HTMLCanvasElement {
  let w = sourceImg.naturalWidth;
  let h = sourceImg.naturalHeight;
  const maxDim = 2200;
  if (Math.max(w, h) > maxDim) {
    const ratio = maxDim / Math.max(w, h);
    w = Math.max(1, Math.round(w * ratio));
    h = Math.max(1, Math.round(h * ratio));
  }

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.drawImage(sourceImg, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const thresh = Math.max(60, Math.min(250, options.threshold));
  const bold = Math.max(0, Math.min(100, options.boldness));
  const gamma = 1 + (bold / 100) * 2.2;
  const softBand = 24;
  const targetRgb = options.inkColor !== "original" ? hexToRgb(options.inkColor) : null;

  // Tính alpha ban đầu theo độ sáng pixel (Luminance)
  const alphaMask = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    if (data[p + 3] < 10) {
      alphaMask[i] = 0;
      continue;
    }
    const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    if (lum >= thresh) {
      alphaMask[i] = 0;
    } else if (lum >= thresh - softBand) {
      const ratio = (thresh - lum) / softBand;
      const boosted = Math.pow(ratio, 1 / gamma);
      alphaMask[i] = clampByte(boosted * 255);
    } else {
      const darkStrength = 1 - lum / Math.max(1, thresh - softBand);
      const boosted = Math.min(1, Math.pow(0.45 + darkStrength * 0.55, 1 / gamma));
      alphaMask[i] = clampByte(boosted * 255);
    }
  }

  // Giãn nở nhẹ (dilation 3x3) khi boldness > 35 để làm dày nét chữ ký mảnh
  const finalAlpha = new Uint8ClampedArray(alphaMask);
  if (bold > 35) {
    const dilateBlend = Math.min(1, (bold - 35) / 65);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const cur = alphaMask[idx];
        const maxNbr = Math.max(
          alphaMask[(y - 1) * w + x],
          alphaMask[(y + 1) * w + x],
          alphaMask[y * w + (x - 1)],
          alphaMask[y * w + (x + 1)]
        );
        if (maxNbr > cur) {
          finalAlpha[idx] = clampByte(cur + (maxNbr - cur) * dilateBlend * 0.72);
        }
      }
    }
  }

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      const a = finalAlpha[idx];
      data[p + 3] = a;

      if (a > 12) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;

        if (targetRgb) {
          data[p] = targetRgb[0];
          data[p + 1] = targetRgb[1];
          data[p + 2] = targetRgb[2];
        } else {
          // Làm đậm màu mực gốc tự nhiên
          const darken = 1 - (bold / 100) * 0.45;
          data[p] = clampByte(data[p] * darken);
          data[p + 1] = clampByte(data[p + 1] * darken);
          data[p + 2] = clampByte(data[p + 2] * darken);
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  if (options.autoCrop && maxX >= minX && maxY >= minY) {
    const pad = 16;
    const cx = Math.max(0, minX - pad);
    const cy = Math.max(0, minY - pad);
    const cw = Math.min(w - cx, maxX - minX + 1 + pad * 2);
    const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2);
    const cropped = document.createElement("canvas");
    cropped.width = cw;
    cropped.height = ch;
    const cctx = cropped.getContext("2d");
    if (cctx) {
      cctx.drawImage(canvas, cx, cy, cw, ch, 0, 0, cw, ch);
      return cropped;
    }
  }

  return canvas;
}
