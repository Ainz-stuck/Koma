import { drawSourceCover } from '@/lib/camera';
import { drawSplitSceneBackdrop } from '@/lib/presets';
import type { SplitSceneId } from '@/types/booth';

// shortcut: loads MediaPipe WASM runtime and selfie_segmenter float16 model from public CDNs;
// upgrade to self-hosted /public/mediapipe assets for fully air-gapped deployments.
export const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';
const SELFIE_SEGMENTER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

export interface SelfieSegmenterHandle {
  segmentForVideo(
    video: HTMLVideoElement,
    timestampMs: number
  ): Float32Array | null;
  width: number;
  height: number;
  close(): void;
}

export interface RenderSegmentedSceneOptions {
  width: number;
  height: number;
  mirror: boolean;
  sceneId: SplitSceneId;
  side: 'full' | 'left' | 'right';
  timestampMs: number;
}

// Reusable scratch canvases for zero-GC real-time mask compositing
let maskCanvas: HTMLCanvasElement | null = null;
let maskCtx: CanvasRenderingContext2D | null = null;
let maskImageData: ImageData | null = null;
let fgCanvas: HTMLCanvasElement | null = null;
let fgCtx: CanvasRenderingContext2D | null = null;

function ensureScratchCanvases(
  maskW: number,
  maskH: number,
  outW: number,
  outH: number
): boolean {
  if (typeof document === 'undefined') return false;

  if (!maskCanvas) {
    maskCanvas = document.createElement('canvas');
    maskCtx = maskCanvas.getContext('2d', { willReadFrequently: false });
  }
  if (!fgCanvas) {
    fgCanvas = document.createElement('canvas');
    fgCtx = fgCanvas.getContext('2d');
  }
  if (!maskCanvas || !maskCtx || !fgCanvas || !fgCtx) return false;

  if (maskCanvas.width !== maskW || maskCanvas.height !== maskH) {
    maskCanvas.width = maskW;
    maskCanvas.height = maskH;
    maskImageData = maskCtx.createImageData(maskW, maskH);
  } else if (!maskImageData) {
    maskImageData = maskCtx.createImageData(maskW, maskH);
  }

  if (fgCanvas.width !== outW || fgCanvas.height !== outH) {
    fgCanvas.width = outW;
    fgCanvas.height = outH;
  }

  return true;
}

/**
 * Lazily initializes MediaPipe ImageSegmenter (selfie_segmenter float16).
 * Never throws — returns null when WASM, WebGL, or network is unavailable so UI
 * gracefully falls back to standard split-screen video.
 */
export async function createSelfieSegmenter(): Promise<SelfieSegmenterHandle | null> {
  if (typeof window === 'undefined') return null;

  try {
    const vision = await import('@mediapipe/tasks-vision');
    const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

    let segmenter: Awaited<ReturnType<typeof vision.ImageSegmenter.createFromOptions>>;
    try {
      segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: SELFIE_SEGMENTER_MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    } catch {
      // Fallback to CPU delegate when WebGL GPU delegate is unavailable
      segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: SELFIE_SEGMENTER_MODEL_URL,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    }

    let closed = false;
    let lastTimestamp = -1;

    const handle: SelfieSegmenterHandle = {
      width: 0,
      height: 0,
      segmentForVideo(video: HTMLVideoElement, timestampMs: number): Float32Array | null {
        if (closed || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
          return null;
        }
        const monotonicTs =
          timestampMs > lastTimestamp ? timestampMs : lastTimestamp + 1;
        lastTimestamp = monotonicTs;

        try {
          const result = segmenter.segmentForVideo(video, monotonicTs);
          try {
            const masks = result.confidenceMasks;
            if (!masks || masks.length === 0) return null;
            // Selfie segmenter outputs either [personMask] or [bgMask, personMask]
            const personMask = masks.length > 1 ? masks[1] : masks[0];
            handle.width = personMask.width;
            handle.height = personMask.height;
            const raw = personMask.getAsFloat32Array();
            return new Float32Array(raw);
          } finally {
            result.close();
          }
        } catch {
          return null;
        }
      },
      close() {
        if (closed) return;
        closed = true;
        try {
          segmenter.close();
        } catch {
          // Ignore double-close errors
        }
      },
    };

    return handle;
  } catch {
    return null;
  }
}

/**
 * Paints the selected virtual split-scene backdrop and composites the feathered
 * foreground person cutout cleanly. Falls back to cover-cropped video if segmenter is null
 * or sceneId is 'none'.
 */
export function renderSegmentedScene(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  segmenter: SelfieSegmenterHandle | null,
  opts: RenderSegmentedSceneOptions
): void {
  const { width, height, mirror, sceneId, side, timestampMs } = opts;
  if (width <= 0 || height <= 0) return;

  if (!segmenter || sceneId === 'none') {
    ctx.fillStyle = '#141210';
    ctx.fillRect(0, 0, width, height);
    drawSourceCover(ctx, video, width, height, mirror);
    return;
  }

  const mask = segmenter.segmentForVideo(video, timestampMs);
  const maskW = segmenter.width;
  const maskH = segmenter.height;

  if (!mask || maskW <= 0 || maskH <= 0 || !ensureScratchCanvases(maskW, maskH, width, height)) {
    ctx.fillStyle = '#141210';
    ctx.fillRect(0, 0, width, height);
    drawSourceCover(ctx, video, width, height, mirror);
    return;
  }

  // 1. Paint virtual split-scene backdrop
  drawSplitSceneBackdrop(ctx, sceneId, width, height, side);

  // 2. Write feathered alpha confidence mask into maskCanvas (smoothstep 0.25..0.72)
  const data = maskImageData!.data;
  const pixelCount = Math.min(mask.length, maskW * maskH);
  for (let i = 0; i < pixelCount; i++) {
    const conf = mask[i];
    let alpha = 0;
    if (conf >= 0.72) {
      alpha = 255;
    } else if (conf > 0.25) {
      const t = (conf - 0.25) / (0.72 - 0.25);
      const smooth = t * t * (3 - 2 * t);
      alpha = Math.round(smooth * 255);
    }
    const idx = i * 4;
    data[idx] = 255;
    data[idx + 1] = 255;
    data[idx + 2] = 255;
    data[idx + 3] = alpha;
  }
  maskCtx!.putImageData(maskImageData!, 0, 0);

  // 3. Draw mirrored cover-fit video into scratch foreground canvas
  fgCtx!.clearRect(0, 0, width, height);
  fgCtx!.globalCompositeOperation = 'source-over';
  drawSourceCover(fgCtx!, video, width, height, mirror);

  // 4. Mask foreground using cover-aligned feathered mask canvas
  fgCtx!.save();
  fgCtx!.globalCompositeOperation = 'destination-in';
  fgCtx!.filter = 'blur(2.5px)';
  drawSourceCover(fgCtx!, maskCanvas!, width, height, mirror);
  fgCtx!.restore();

  // 5. Composite foreground person cleanly over virtual scene backdrop
  ctx.drawImage(fgCanvas!, 0, 0, width, height);
}
