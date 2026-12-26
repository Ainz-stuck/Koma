export type CustomStickerShape = 'original' | 'circle' | 'polaroid';

export const MAX_CUSTOM_STICKER_CHARS = 155_000;

export interface PreparedCustomSticker {
  dataUrl: string;
  aspect: number;
}

const ORIGINAL_MAX_DIM = 256;
const CIRCLE_SIZE = 240;
const POLAROID_WIDTH = 220;
const POLAROID_HEIGHT = 256;

const MIN_ASPECT = 0.25;
const MAX_ASPECT = 4;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.length > 0) {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => {
      reject(new Error('Failed to read the selected image file.'));
    };
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        reject(new Error('The selected image has invalid dimensions.'));
      }
    };
    img.onerror = () => {
      reject(new Error('Could not decode the selected image. Try PNG, JPG, or WebP.'));
    };
    img.src = src;
  });
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawImageCoverRect(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;
  const srcAspect = srcW / srcH;
  const dstAspect = dw / dh;

  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (srcAspect > dstAspect) {
    sw = srcH * dstAspect;
    sx = (srcW - sw) / 2;
  } else if (srcAspect < dstAspect) {
    sh = srcW / dstAspect;
    sy = (srcH - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function renderStickerCanvas(
  img: HTMLImageElement,
  shape: CustomStickerShape,
  scaleFactor = 1
): { canvas: HTMLCanvasElement; aspect: number } {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable in this browser.');
  }

  const configureContext = (): void => {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
  };

  if (shape === 'circle') {
    const size = Math.max(64, Math.round(CIRCLE_SIZE * scaleFactor));
    canvas.width = size;
    canvas.height = size;
    configureContext();

    const cx = size / 2;
    const cy = size / 2;
    const pad = Math.max(2, Math.round(size * (4 / CIRCLE_SIZE)));
    const rimWidth = Math.max(4, Math.round(size * (8 / CIRCLE_SIZE)));
    const outerR = size / 2 - pad;
    const innerR = Math.max(12, outerR - rimWidth);

    // Crisp ivory die-cut sticker rim
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fillStyle = '#FAF6F0';
    ctx.fill();
    ctx.lineWidth = Math.max(1, size * 0.006);
    ctx.strokeStyle = 'rgba(24, 21, 18, 0.22)';
    ctx.stroke();
    ctx.restore();

    // Circular cover-cropped photo
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.clip();
    drawImageCoverRect(
      ctx,
      img,
      cx - innerR,
      cy - innerR,
      innerR * 2,
      innerR * 2
    );
    ctx.restore();

    // Subtle inner hairline separating photo from die-cut border
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1, size * 0.0045);
    ctx.strokeStyle = 'rgba(24, 21, 18, 0.14)';
    ctx.stroke();
    ctx.restore();

    return { canvas, aspect: 1 };
  }

  if (shape === 'polaroid') {
    const w = Math.max(64, Math.round(POLAROID_WIDTH * scaleFactor));
    const h = Math.max(74, Math.round(POLAROID_HEIGHT * scaleFactor));
    canvas.width = w;
    canvas.height = h;
    configureContext();

    const inset = Math.max(1.5, w * 0.01);
    const radius = Math.max(3, w * 0.036);
    const cardW = w - inset * 2;
    const cardH = h - inset * 2;

    // Archival ivory Polaroid paper card
    const paperGrad = ctx.createLinearGradient(0, inset, 0, h - inset);
    paperGrad.addColorStop(0, '#FCF9F4');
    paperGrad.addColorStop(1, '#F3ECE1');

    ctx.save();
    traceRoundedRect(ctx, inset, inset, cardW, cardH, radius);
    ctx.fillStyle = paperGrad;
    ctx.fill();
    ctx.lineWidth = Math.max(1, w * 0.007);
    ctx.strokeStyle = 'rgba(24, 21, 18, 0.2)';
    ctx.stroke();
    ctx.restore();

    // Cover-cropped photo inset with generous Polaroid bottom chin
    const sidePad = Math.round(w * (15 / POLAROID_WIDTH));
    const topPad = Math.round(w * (15 / POLAROID_WIDTH));
    const photoW = w - sidePad * 2;
    const photoH = photoW; // square instant-film frame leaving classic bottom margin

    ctx.save();
    traceRoundedRect(ctx, sidePad, topPad, photoW, photoH, Math.max(1.5, radius * 0.3));
    ctx.clip();
    drawImageCoverRect(ctx, img, sidePad, topPad, photoW, photoH);
    ctx.restore();

    // Delicate inner matte hairline
    ctx.save();
    traceRoundedRect(ctx, sidePad, topPad, photoW, photoH, Math.max(1.5, radius * 0.3));
    ctx.lineWidth = Math.max(1, w * 0.005);
    ctx.strokeStyle = 'rgba(24, 21, 18, 0.14)';
    ctx.stroke();
    ctx.restore();

    return { canvas, aspect: Number((w / h).toFixed(4)) };
  }

  // 'original': preserve natural aspect ratio cleanly within 256×256
  // Clamp extreme panoramic ratios into [0.25, 4] via center-crop so server aspect validation passes
  const rawAspect = img.naturalWidth / img.naturalHeight;
  const clampedAspect = Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, rawAspect));
  const maxDim = Math.max(48, Math.round(ORIGINAL_MAX_DIM * scaleFactor));

  let outW: number;
  let outH: number;
  if (clampedAspect >= 1) {
    outW = Math.min(maxDim, Math.max(1, Math.round(img.naturalWidth * scaleFactor)));
    outH = Math.max(1, Math.round(outW / clampedAspect));
    if (outH > maxDim) {
      outH = maxDim;
      outW = Math.max(1, Math.round(outH * clampedAspect));
    }
  } else {
    outH = Math.min(maxDim, Math.max(1, Math.round(img.naturalHeight * scaleFactor)));
    outW = Math.max(1, Math.round(outH * clampedAspect));
    if (outW > maxDim) {
      outW = maxDim;
      outH = Math.max(1, Math.round(outW / clampedAspect));
    }
  }

  canvas.width = outW;
  canvas.height = outH;
  configureContext();
  drawImageCoverRect(ctx, img, 0, 0, outW, outH);

  return {
    canvas,
    aspect: Number((outW / outH).toFixed(4)),
  };
}

function encodeCanvasWithinBudget(canvas: HTMLCanvasElement): string | null {
  const webpQualities = [0.86, 0.78, 0.72, 0.65];
  let webpSupported = true;

  for (const quality of webpQualities) {
    let candidate = '';
    try {
      candidate = canvas.toDataURL('image/webp', quality);
    } catch {
      webpSupported = false;
      break;
    }
    if (!candidate.startsWith('data:image/webp')) {
      webpSupported = false;
      break;
    }
    if (candidate.length <= MAX_CUSTOM_STICKER_CHARS) {
      return candidate;
    }
  }

  if (!webpSupported) {
    try {
      const pngCandidate = canvas.toDataURL('image/png');
      if (
        pngCandidate.startsWith('data:image/png') &&
        pngCandidate.length <= MAX_CUSTOM_STICKER_CHARS
      ) {
        return pngCandidate;
      }
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Validates, decodes, shapes, and encodes a user-selected image into a compact
 * raster data URL (<= MAX_CUSTOM_STICKER_CHARS) ready for live Duo sync & Film Roll storage.
 */
export async function prepareCustomSticker(
  file: File,
  shape: CustomStickerShape = 'original'
): Promise<PreparedCustomSticker> {
  if (typeof document === 'undefined') {
    throw new Error('Custom sticker upload is only supported in the browser.');
  }
  if (!file || typeof file.type !== 'string' || !file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (PNG, JPG, WebP, or GIF).');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  // Try full target resolution first, stepping down cleanly if PNG fallback exceeds budget
  const scaleSteps = [1, 0.8, 0.64];
  for (const scaleFactor of scaleSteps) {
    const { canvas, aspect } = renderStickerCanvas(img, shape, scaleFactor);
    const dataUrl = encodeCanvasWithinBudget(canvas);
    if (dataUrl) {
      return { dataUrl, aspect };
    }
  }

  throw new Error(
    'This image is too detailed to fit as a live sticker. Try a simpler or smaller image.'
  );
}
