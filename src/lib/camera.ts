export interface CameraStreamOptions {
  deviceId?: string;
  audio?: boolean;
}

export interface CaptureFrameOptions {
  width: number;
  height: number;
  mirror?: boolean;
  filterCss?: string;
  quality?: number;
}

/**
 * Enumerates available video input devices. Returns [] on SSR or unsupported browsers.
 */
export async function listVideoDevices(): Promise<MediaDeviceInfo[]> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== 'function'
  ) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput');
  } catch {
    return [];
  }
}

/**
 * Starts a local camera MediaStream targeting ideal 1280x960 with graceful fallbacks
 * if exact device constraints or audio capture fail.
 */
export async function startCameraStream(
  opts: CameraStreamOptions = {}
): Promise<MediaStream> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    throw new Error('Camera access is not supported in this browser.');
  }

  const wantAudio = Boolean(opts.audio);
  const videoBase: MediaTrackConstraints = {
    width: { ideal: 1280 },
    height: { ideal: 960 },
  };

  const candidates: MediaStreamConstraints[] = [];

  if (opts.deviceId) {
    candidates.push({
      video: { ...videoBase, deviceId: { exact: opts.deviceId } },
      audio: wantAudio,
    });
    candidates.push({
      video: { ...videoBase, deviceId: { ideal: opts.deviceId } },
      audio: wantAudio,
    });
  } else {
    candidates.push({
      video: { ...videoBase, facingMode: 'user' },
      audio: wantAudio,
    });
  }

  if (wantAudio) {
    candidates.push({
      video: opts.deviceId
        ? { ...videoBase, deviceId: { ideal: opts.deviceId } }
        : { ...videoBase, facingMode: 'user' },
      audio: false,
    });
  }

  candidates.push({ video: true, audio: false });

  let lastError: unknown;
  for (const constraints of candidates) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to start camera stream.');
}

/**
 * Safely stops every media track in a stream.
 */
export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore tracks already ended by the browser
    }
  }
}

export function getSourceDimensions(
  source: HTMLVideoElement | HTMLCanvasElement
): { width: number; height: number } {
  if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight };
  }
  return { width: source.width, height: source.height };
}

export interface CoverCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Computes the centered source crop rectangle for cover-fitting srcW×srcH into dstW×dstH.
 */
export function computeCoverCrop(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): CoverCropRect | null {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) return null;

  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;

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

  return { sx, sy, sw, sh };
}

/**
 * Traces a rounded rectangle path on a 2D canvas context.
 */
export function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Draws a video or canvas into a target box with center-crop cover fit and optional mirror.
 */
export function drawSourceCover(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLCanvasElement,
  targetWidth: number,
  targetHeight: number,
  mirror = false
): boolean {
  const { width: srcW, height: srcH } = getSourceDimensions(source);
  const crop = computeCoverCrop(srcW, srcH, targetWidth, targetHeight);
  if (!crop) return false;

  ctx.save();
  if (mirror) {
    ctx.translate(targetWidth, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(
    source,
    crop.sx,
    crop.sy,
    crop.sw,
    crop.sh,
    0,
    0,
    targetWidth,
    targetHeight
  );
  ctx.restore();
  return true;
}

/**
 * Captures a crisp center-cropped JPEG data URL from a live <video> or <canvas>.
 */
export function captureFrameDataUrl(
  source: HTMLVideoElement | HTMLCanvasElement,
  opts: CaptureFrameOptions
): string {
  if (typeof document === 'undefined') return '';
  const width = Math.max(1, Math.round(opts.width));
  const height = Math.max(1, Math.round(opts.height));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#141210';
  ctx.fillRect(0, 0, width, height);

  if (opts.filterCss && opts.filterCss !== 'none') {
    ctx.filter = opts.filterCss;
  }
  drawSourceCover(ctx, source, width, height, Boolean(opts.mirror));
  ctx.filter = 'none';

  const quality = Math.min(1, Math.max(0.1, opts.quality ?? 0.92));
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Rolling pre-shutter ring buffer capturing lightweight ~380px JPEG frames
 * for animated Live Strips without relying on codec-specific MediaRecorder APIs.
 */
export class PreShutterBuffer {
  private readonly maxFrames: number;
  private frames: string[] = [];
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  constructor(maxFrames = 8) {
    this.maxFrames = Math.max(1, Math.floor(maxFrames));
  }

  push(source: HTMLVideoElement | HTMLCanvasElement, mirror = false): void {
    if (typeof document === 'undefined') return;
    const { width: srcW, height: srcH } = getSourceDimensions(source);
    if (srcW <= 0 || srcH <= 0) return;

    const targetW = 380;
    const aspect = srcH / srcW;
    const targetH = Math.max(120, Math.min(640, Math.round(targetW * aspect)));

    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.ctx = this.canvas.getContext('2d');
    }
    if (!this.canvas || !this.ctx) return;

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const drawn = drawSourceCover(this.ctx, source, targetW, targetH, mirror);
    if (!drawn) return;

    const dataUrl = this.canvas.toDataURL('image/jpeg', 0.72);
    if (dataUrl.length === 0) return;

    this.frames.push(dataUrl);
    if (this.frames.length > this.maxFrames) {
      this.frames.splice(0, this.frames.length - this.maxFrames);
    }
  }

  snapshot(): string[] {
    return [...this.frames];
  }

  clear(): void {
    this.frames = [];
  }
}
