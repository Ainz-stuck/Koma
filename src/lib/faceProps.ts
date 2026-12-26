import type { FacePropId, PoseGuideId } from '@/types/booth';

// shortcut: loads MediaPipe WASM runtime and face_landmarker float16 model from public CDNs;
// upgrade to self-hosted /public/mediapipe assets for fully air-gapped deployments.
const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// ─── MEDIAPIPE FACE LANDMARKER ────────────────────────────────────────────────

export interface FaceLandmarkPoint {
  x: number;
  y: number;
  z?: number;
}

export interface FaceLandmarkerHandle {
  detectForVideo(
    video: HTMLVideoElement,
    timestampMs: number
  ): FaceLandmarkPoint[][] | null;
  close(): void;
}

export interface DrawFacePropOptions {
  width: number;
  height: number;
  srcWidth: number;
  srcHeight: number;
  mirror: boolean;
}

/**
 * Lazily initializes MediaPipe FaceLandmarker (float16) with automatic GPU → CPU
 * fallback and monotonic timestamps. Never throws — returns null safely if WASM,
 * WebGL, or network assets are unavailable.
 */
export async function createFaceLandmarker(): Promise<FaceLandmarkerHandle | null> {
  if (typeof window === 'undefined') return null;

  try {
    const vision = await import('@mediapipe/tasks-vision');
    const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

    const baseTaskConfig = {
      runningMode: 'VIDEO' as const,
      numFaces: 2,
      minFaceDetectionConfidence: 0.45,
      minFacePresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    };

    let landmarker: Awaited<ReturnType<typeof vision.FaceLandmarker.createFromOptions>>;
    try {
      landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
        ...baseTaskConfig,
        baseOptions: {
          modelAssetPath: FACE_LANDMARKER_MODEL_URL,
          delegate: 'GPU',
        },
      });
    } catch {
      // Fallback to CPU delegate when WebGL GPU delegate is unavailable
      landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
        ...baseTaskConfig,
        baseOptions: {
          modelAssetPath: FACE_LANDMARKER_MODEL_URL,
          delegate: 'CPU',
        },
      });
    }

    let closed = false;
    let lastTimestamp = -1;

    return {
      detectForVideo(
        video: HTMLVideoElement,
        timestampMs: number
      ): FaceLandmarkPoint[][] | null {
        if (
          closed ||
          video.readyState < 2 ||
          video.videoWidth <= 0 ||
          video.videoHeight <= 0
        ) {
          return null;
        }

        const monotonicTs =
          timestampMs > lastTimestamp ? timestampMs : lastTimestamp + 1;
        lastTimestamp = monotonicTs;

        try {
          const result = landmarker.detectForVideo(video, monotonicTs);
          const detected = result.faceLandmarks;
          if (!detected || detected.length === 0) return null;
          return detected.map((face) =>
            face.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z }))
          );
        } catch {
          return null;
        }
      },
      close() {
        if (closed) return;
        closed = true;
        try {
          landmarker.close();
        } catch {
          // Ignore double-close errors
        }
      },
    };
  } catch {
    return null;
  }
}

// ─── AR FACE PROPS CATALOG ────────────────────────────────────────────────────

export interface FacePropDef {
  id: FacePropId;
  name: string;
  swatch: string;
}

export const FACE_PROPS: FacePropDef[] = [
  { id: 'none', name: 'None', swatch: '#756A60' },
  { id: 'heart-shades', name: 'Heart Shades', swatch: '#E84E3C' },
  { id: 'vintage-tortoise', name: 'Vintage Tortoise', swatch: '#8C4E27' },
  { id: 'satin-bow', name: 'Satin Bow', swatch: '#F29CB4' },
  { id: 'cat-ears', name: 'Cat Ears', swatch: '#2B2220' },
  { id: 'rosy-freckles', name: 'Rosy Freckles', swatch: '#E87B8A' },
  { id: 'sparkle-halo', name: 'Sparkle Halo', swatch: '#D6A756' },
  { id: 'pixel-shades', name: 'Pixel Shades', swatch: '#181512' },
];

export function getFacePropById(id: FacePropId): FacePropDef {
  return FACE_PROPS.find((p) => p.id === id) ?? FACE_PROPS[0];
}

// ─── COVER-CROP LANDMARK GEOMETRY ─────────────────────────────────────────────

interface Point2D {
  x: number;
  y: number;
}

interface CoverCropMetrics {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  srcWidth: number;
  srcHeight: number;
  width: number;
  height: number;
  mirror: boolean;
}

function computeCoverCropMetrics(opts: DrawFacePropOptions): CoverCropMetrics | null {
  const { width, height, srcWidth, srcHeight, mirror } = opts;
  if (width <= 0 || height <= 0 || srcWidth <= 0 || srcHeight <= 0) {
    return null;
  }

  // Exact same center-crop cover transform used in src/lib/camera.ts drawSourceCover
  const srcAspect = srcWidth / srcHeight;
  const dstAspect = width / height;

  let sx = 0;
  let sy = 0;
  let sw = srcWidth;
  let sh = srcHeight;

  if (srcAspect > dstAspect) {
    sw = srcHeight * dstAspect;
    sx = (srcWidth - sw) / 2;
  } else if (srcAspect < dstAspect) {
    sh = srcWidth / dstAspect;
    sy = (srcHeight - sh) / 2;
  }

  return { sx, sy, sw, sh, srcWidth, srcHeight, width, height, mirror };
}

/**
 * Maps a normalized MediaPipe video landmark (0..1) through the exact drawSourceCover
 * crop and optional horizontal mirror into target canvas pixel coordinates.
 */
export function mapFaceLandmarkPoint(
  lm: FaceLandmarkPoint,
  opts: DrawFacePropOptions
): Point2D | null {
  const m = computeCoverCropMetrics(opts);
  if (!m) return null;
  return mapLandmarkWithMetrics(lm, m);
}

function mapLandmarkWithMetrics(
  lm: FaceLandmarkPoint,
  m: CoverCropMetrics
): Point2D {
  const px = lm.x * m.srcWidth;
  const py = lm.y * m.srcHeight;
  const xRaw = ((px - m.sx) / m.sw) * m.width;
  const y = ((py - m.sy) / m.sh) * m.height;
  return {
    x: m.mirror ? m.width - xRaw : xRaw,
    y,
  };
}

interface FaceAnchorFrame {
  screenLeftEye: Point2D;
  screenRightEye: Point2D;
  eyeCenter: Point2D;
  bridgeAnchor: Point2D;
  noseBridge: Point2D;
  forehead: Point2D;
  chin: Point2D;
  screenLeftCheek: Point2D;
  screenRightCheek: Point2D;
  interOcularDist: number;
  faceHeight: number;
  angle: number;
  /** Unit vector pointing from chin toward forehead crown */
  upX: number;
  upY: number;
}

// MediaPipe 468/478 canonical face landmark indices
const LM_RIGHT_EYE_OUTER = 33; // viewer's left in unmirrored image
const LM_LEFT_EYE_OUTER = 263; // viewer's right in unmirrored image
const LM_NOSE_BRIDGE = 168;
const LM_FOREHEAD_CROWN = 10;
const LM_RIGHT_CHEEK = 50; // viewer's left in unmirrored image
const LM_LEFT_CHEEK = 280; // viewer's right in unmirrored image
const LM_CHIN = 152;
const MIN_REQUIRED_LANDMARKS = 281;

function extractFaceAnchorFrame(
  landmarks: FaceLandmarkPoint[],
  m: CoverCropMetrics
): FaceAnchorFrame | null {
  if (landmarks.length < MIN_REQUIRED_LANDMARKS) return null;

  const p33 = mapLandmarkWithMetrics(landmarks[LM_RIGHT_EYE_OUTER], m);
  const p263 = mapLandmarkWithMetrics(landmarks[LM_LEFT_EYE_OUTER], m);
  const noseBridge = mapLandmarkWithMetrics(landmarks[LM_NOSE_BRIDGE], m);
  const forehead = mapLandmarkWithMetrics(landmarks[LM_FOREHEAD_CROWN], m);
  const p50 = mapLandmarkWithMetrics(landmarks[LM_RIGHT_CHEEK], m);
  const p280 = mapLandmarkWithMetrics(landmarks[LM_LEFT_CHEEK], m);
  const chin = mapLandmarkWithMetrics(landmarks[LM_CHIN], m);

  // Swap canonical left/right pairs when mirrored so screenLeft -> screenRight always points +X
  const screenLeftEye = m.mirror ? p263 : p33;
  const screenRightEye = m.mirror ? p33 : p263;
  const screenLeftCheek = m.mirror ? p280 : p50;
  const screenRightCheek = m.mirror ? p50 : p280;

  const dx = screenRightEye.x - screenLeftEye.x;
  const dy = screenRightEye.y - screenLeftEye.y;
  const interOcularDist = Math.hypot(dx, dy);
  if (!Number.isFinite(interOcularDist) || interOcularDist < 8) return null;

  const angle = Math.atan2(dy, dx);
  const faceHeight = Math.max(
    interOcularDist * 1.15,
    Math.hypot(forehead.x - chin.x, forehead.y - chin.y)
  );

  const eyeCenter: Point2D = {
    x: (screenLeftEye.x + screenRightEye.x) * 0.5,
    y: (screenLeftEye.y + screenRightEye.y) * 0.5,
  };

  const bridgeAnchor: Point2D = {
    x: eyeCenter.x * 0.55 + noseBridge.x * 0.45,
    y: eyeCenter.y * 0.62 + noseBridge.y * 0.38,
  };

  // Upward facial axis orthogonal to eye line (rotated -90 deg from screenLeft->screenRight)
  const upX = Math.sin(angle);
  const upY = -Math.cos(angle);

  return {
    screenLeftEye,
    screenRightEye,
    eyeCenter,
    bridgeAnchor,
    noseBridge,
    forehead,
    chin,
    screenLeftCheek,
    screenRightCheek,
    interOcularDist,
    faceHeight,
    angle,
    upX,
    upY,
  };
}

// ─── VECTOR PROP PAINTERS ─────────────────────────────────────────────────────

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

function traceHeartPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number
): void {
  const halfW = w * 0.5;
  const topY = cy - h * 0.44;
  const cleftY = cy - h * 0.22;
  const bottomY = cy + h * 0.54;

  ctx.beginPath();
  ctx.moveTo(cx, cleftY);
  ctx.bezierCurveTo(
    cx - halfW * 0.28,
    topY - h * 0.14,
    cx - halfW * 1.05,
    topY - h * 0.04,
    cx - halfW,
    cy - h * 0.02
  );
  ctx.bezierCurveTo(
    cx - halfW * 0.96,
    cy + h * 0.32,
    cx - halfW * 0.36,
    cy + h * 0.42,
    cx,
    bottomY
  );
  ctx.bezierCurveTo(
    cx + halfW * 0.36,
    cy + h * 0.42,
    cx + halfW * 0.96,
    cy + h * 0.32,
    cx + halfW,
    cy - h * 0.02
  );
  ctx.bezierCurveTo(
    cx + halfW * 1.05,
    topY - h * 0.04,
    cx + halfW * 0.28,
    topY - h * 0.14,
    cx,
    cleftY
  );
  ctx.closePath();
}

function drawHeartShades(
  ctx: CanvasRenderingContext2D,
  f: FaceAnchorFrame
): void {
  const d = f.interOcularDist;
  const lensOffset = d * 0.4;
  const outerW = d * 0.72;
  const outerH = d * 0.66;
  const innerW = outerW * 0.76;
  const innerH = outerH * 0.74;

  ctx.save();
  ctx.translate(f.bridgeAnchor.x, f.bridgeAnchor.y);
  ctx.rotate(f.angle);
  ctx.translate(0, d * 0.03);

  // Subtle drop shadow onto face
  ctx.save();
  ctx.shadowColor = 'rgba(24, 16, 14, 0.28)';
  ctx.shadowBlur = Math.max(4, d * 0.08);
  ctx.shadowOffsetY = d * 0.035;

  // Temple end-pieces
  ctx.strokeStyle = '#C99A4E';
  ctx.lineWidth = Math.max(2, d * 0.045);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-lensOffset - outerW * 0.44, -outerH * 0.12);
  ctx.lineTo(-lensOffset - outerW * 0.56, -outerH * 0.14);
  ctx.moveTo(lensOffset + outerW * 0.44, -outerH * 0.12);
  ctx.lineTo(lensOffset + outerW * 0.56, -outerH * 0.14);
  ctx.stroke();

  // Arched champagne-brass nose bridge
  ctx.beginPath();
  ctx.moveTo(-d * 0.11, -outerH * 0.08);
  ctx.quadraticCurveTo(0, -outerH * 0.22, d * 0.11, -outerH * 0.08);
  ctx.stroke();

  // Coral acetate heart rims
  const rimGrad = ctx.createLinearGradient(0, -outerH * 0.5, 0, outerH * 0.55);
  rimGrad.addColorStop(0, '#F56250');
  rimGrad.addColorStop(0.55, '#E84E3C');
  rimGrad.addColorStop(1, '#BE2E21');

  for (const side of [-1, 1] as const) {
    const lx = side * lensOffset;
    traceHeartPath(ctx, lx, 0, outerW, outerH);
    ctx.fillStyle = rimGrad;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, d * 0.024);
    ctx.strokeStyle = '#241715';
    ctx.stroke();
  }
  ctx.restore();

  // Tinted rose-espresso lenses + glossy white specular highlights
  for (const side of [-1, 1] as const) {
    const lx = side * lensOffset;
    const lensGrad = ctx.createLinearGradient(
      lx - innerW * 0.4,
      -innerH * 0.45,
      lx + innerW * 0.4,
      innerH * 0.5
    );
    lensGrad.addColorStop(0, 'rgba(72, 22, 28, 0.78)');
    lensGrad.addColorStop(0.55, 'rgba(136, 36, 46, 0.64)');
    lensGrad.addColorStop(1, 'rgba(218, 98, 96, 0.56)');

    traceHeartPath(ctx, lx, d * 0.008, innerW, innerH);
    ctx.fillStyle = lensGrad;
    ctx.fill();

    // Inner lens rim bevel
    ctx.lineWidth = Math.max(1, d * 0.015);
    ctx.strokeStyle = 'rgba(255, 222, 214, 0.35)';
    ctx.stroke();

    // Glossy specular crescent & pinpoint dot
    ctx.save();
    traceHeartPath(ctx, lx, d * 0.008, innerW, innerH);
    ctx.clip();

    ctx.strokeStyle = 'rgba(255, 250, 246, 0.88)';
    ctx.lineWidth = Math.max(2, d * 0.044);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(lx - innerW * 0.16, -innerH * 0.04, innerW * 0.24, Math.PI * 1.12, Math.PI * 1.56);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 252, 248, 0.92)';
    ctx.beginPath();
    ctx.arc(lx - innerW * 0.27, innerH * 0.08, Math.max(1.5, d * 0.025), 0, Math.PI * 2);
    ctx.fill();

    // Diagonal glass sheen band
    ctx.fillStyle = 'rgba(255, 246, 240, 0.16)';
    ctx.beginPath();
    ctx.moveTo(lx + innerW * 0.08, -innerH * 0.55);
    ctx.lineTo(lx + innerW * 0.32, -innerH * 0.55);
    ctx.lineTo(lx - innerW * 0.18, innerH * 0.6);
    ctx.lineTo(lx - innerW * 0.38, innerH * 0.6);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  ctx.restore();
}

function tracePantosLensPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number
): void {
  // Editorial rounded-pantos frame (flatter top brow, deeper rounded lower cheek)
  ctx.beginPath();
  ctx.moveTo(cx - rx * 0.86, cy - ry * 0.72);
  ctx.quadraticCurveTo(cx, cy - ry * 1.02, cx + rx * 0.86, cy - ry * 0.72);
  ctx.bezierCurveTo(
    cx + rx * 1.08,
    cy - ry * 0.4,
    cx + rx * 1.02,
    cy + ry * 0.82,
    cx + rx * 0.22,
    cy + ry * 0.98
  );
  ctx.quadraticCurveTo(cx, cy + ry * 1.04, cx - rx * 0.22, cy + ry * 0.98);
  ctx.bezierCurveTo(
    cx - rx * 1.02,
    cy + ry * 0.82,
    cx - rx * 1.08,
    cy - ry * 0.4,
    cx - rx * 0.86,
    cy - ry * 0.72
  );
  ctx.closePath();
}

const TORTOISE_SPECKLES: ReadonlyArray<{
  nx: number;
  ny: number;
  nr: number;
  color: string;
}> = [
  { nx: -0.78, ny: -0.58, nr: 0.24, color: '#D48A3B' },
  { nx: -0.25, ny: -0.82, nr: 0.22, color: '#E2A34F' },
  { nx: 0.45, ny: -0.72, nr: 0.26, color: '#B86424' },
  { nx: 0.86, ny: -0.22, nr: 0.24, color: '#D9913F' },
  { nx: 0.72, ny: 0.48, nr: 0.25, color: '#AA581E' },
  { nx: 0.12, ny: 0.86, nr: 0.24, color: '#E09B46' },
  { nx: -0.52, ny: 0.72, nr: 0.25, color: '#C6742C' },
  { nx: -0.92, ny: 0.14, nr: 0.22, color: '#E6A858' },
];

function drawVintageTortoise(
  ctx: CanvasRenderingContext2D,
  f: FaceAnchorFrame
): void {
  const d = f.interOcularDist;
  const lensOffset = d * 0.39;
  const rx = d * 0.31;
  const ry = d * 0.275;
  const rimWidth = Math.max(3, d * 0.072);

  ctx.save();
  ctx.translate(f.bridgeAnchor.x, f.bridgeAnchor.y);
  ctx.rotate(f.angle);
  ctx.translate(0, d * 0.02);

  // Subtle brass keyhole bridge + nose pads
  const brassGrad = ctx.createLinearGradient(-d * 0.14, -ry * 0.2, d * 0.14, ry * 0.1);
  brassGrad.addColorStop(0, '#E4C27A');
  brassGrad.addColorStop(0.5, '#C99A4E');
  brassGrad.addColorStop(1, '#9E7332');

  ctx.strokeStyle = brassGrad;
  ctx.lineWidth = Math.max(2.2, d * 0.044);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-d * 0.11, -ry * 0.16);
  ctx.quadraticCurveTo(0, -ry * 0.44, d * 0.11, -ry * 0.16);
  ctx.stroke();

  // Brass temple lug arms
  ctx.beginPath();
  ctx.moveTo(-lensOffset - rx * 0.96, -ry * 0.44);
  ctx.lineTo(-lensOffset - rx * 1.18, -ry * 0.48);
  ctx.moveTo(lensOffset + rx * 0.96, -ry * 0.44);
  ctx.lineTo(lensOffset + rx * 1.18, -ry * 0.48);
  ctx.stroke();

  for (const side of [-1, 1] as const) {
    const lx = side * lensOffset;

    // Warm translucent amber-smoke optical lens
    ctx.save();
    tracePantosLensPath(ctx, lx, 0, rx, ry);
    const tintGrad = ctx.createLinearGradient(lx, -ry, lx, ry);
    tintGrad.addColorStop(0, 'rgba(56, 38, 22, 0.34)');
    tintGrad.addColorStop(0.65, 'rgba(92, 64, 34, 0.20)');
    tintGrad.addColorStop(1, 'rgba(130, 92, 48, 0.14)');
    ctx.fillStyle = tintGrad;
    ctx.fill();

    // Diagonal studio glass reflections clipped inside lens
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 250, 240, 0.24)';
    ctx.beginPath();
    ctx.moveTo(lx - rx * 0.65, -ry * 1.1);
    ctx.lineTo(lx - rx * 0.3, -ry * 1.1);
    ctx.lineTo(lx - rx * 0.85, ry * 1.1);
    ctx.lineTo(lx - rx * 1.12, ry * 1.1);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 250, 240, 0.13)';
    ctx.beginPath();
    ctx.moveTo(lx - rx * 0.12, -ry * 1.1);
    ctx.lineTo(lx + rx * 0.04, -ry * 1.1);
    ctx.lineTo(lx - rx * 0.48, ry * 1.1);
    ctx.lineTo(lx - rx * 0.62, ry * 1.1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Acetate tortoiseshell rim (base espresso-amber + organic honey speckles)
    ctx.save();
    ctx.shadowColor = 'rgba(20, 14, 10, 0.24)';
    ctx.shadowBlur = Math.max(3, d * 0.06);
    ctx.shadowOffsetY = d * 0.025;

    tracePantosLensPath(ctx, lx, 0, rx, ry);
    ctx.lineWidth = rimWidth;
    ctx.strokeStyle = '#3A2114';
    ctx.stroke();
    ctx.restore();

    // Mottled tortoiseshell amber flecks along rim perimeter
    ctx.save();
    tracePantosLensPath(ctx, lx, 0, rx + rimWidth * 0.45, ry + rimWidth * 0.45);
    tracePantosLensPath(ctx, lx, 0, rx - rimWidth * 0.45, ry - rimWidth * 0.45);
    ctx.clip('evenodd');

    for (const sp of TORTOISE_SPECKLES) {
      ctx.fillStyle = sp.color;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.ellipse(
        lx + sp.nx * rx * side,
        sp.ny * ry,
        sp.nr * rx,
        sp.nr * ry * 0.82,
        side * 0.4,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.restore();

    // Subtle glossy rim highlight + brass brow corner pins
    tracePantosLensPath(ctx, lx, 0, rx, ry);
    ctx.lineWidth = Math.max(1, d * 0.012);
    ctx.strokeStyle = 'rgba(255, 226, 184, 0.28)';
    ctx.stroke();

    // Twin editorial rivet pins on outer upper brow
    ctx.fillStyle = '#E4C27A';
    const pinX = lx + side * rx * 0.84;
    const pinY = -ry * 0.56;
    const pinR = Math.max(1.2, d * 0.016);
    ctx.beginPath();
    ctx.arc(pinX, pinY, pinR, 0, Math.PI * 2);
    ctx.arc(pinX - side * pinR * 2.5, pinY - pinR * 0.5, pinR * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawSatinBow(
  ctx: CanvasRenderingContext2D,
  f: FaceAnchorFrame
): void {
  const d = f.interOcularDist;
  const lift = f.faceHeight * 0.14;
  const cx = f.forehead.x + f.upX * lift;
  const cy = f.forehead.y + f.upY * lift;
  const span = d * 0.86;
  const loopH = d * 0.36;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(f.angle);

  ctx.shadowColor = 'rgba(34, 18, 24, 0.22)';
  ctx.shadowBlur = Math.max(4, d * 0.08);
  ctx.shadowOffsetY = d * 0.04;

  // Flowing notched satin tails draping slightly outward
  for (const side of [-1, 1] as const) {
    const tailGrad = ctx.createLinearGradient(0, 0, side * span * 0.45, loopH * 1.45);
    tailGrad.addColorStop(0, '#D46A89');
    tailGrad.addColorStop(0.5, '#F39CB5');
    tailGrad.addColorStop(1, '#FAD4E1');

    ctx.beginPath();
    ctx.moveTo(side * d * 0.06, d * 0.02);
    ctx.quadraticCurveTo(
      side * span * 0.28,
      loopH * 0.45,
      side * span * 0.44,
      loopH * 1.25
    );
    ctx.lineTo(side * span * 0.31, loopH * 1.04);
    ctx.lineTo(side * span * 0.22, loopH * 1.32);
    ctx.quadraticCurveTo(
      side * span * 0.12,
      loopH * 0.62,
      side * d * 0.01,
      d * 0.08
    );
    ctx.closePath();
    ctx.fillStyle = tailGrad;
    ctx.fill();
    ctx.lineWidth = Math.max(1.2, d * 0.016);
    ctx.strokeStyle = 'rgba(72, 30, 44, 0.45)';
    ctx.stroke();
  }

  // Outer silk bow loops (back layer + luminous front satin sheen)
  for (const side of [-1, 1] as const) {
    const loopGrad = ctx.createLinearGradient(0, -loopH, side * span * 0.62, loopH * 0.65);
    loopGrad.addColorStop(0, '#FDE7EF');
    loopGrad.addColorStop(0.45, '#F39BB4');
    loopGrad.addColorStop(0.85, '#DC7391');
    loopGrad.addColorStop(1, '#BE5574');

    ctx.beginPath();
    ctx.moveTo(0, -d * 0.03);
    ctx.bezierCurveTo(
      side * span * 0.26,
      -loopH * 1.18,
      side * span * 0.72,
      -loopH * 0.88,
      side * span * 0.64,
      -loopH * 0.06
    );
    ctx.bezierCurveTo(
      side * span * 0.58,
      loopH * 0.64,
      side * span * 0.22,
      loopH * 0.56,
      0,
      d * 0.06
    );
    ctx.closePath();
    ctx.fillStyle = loopGrad;
    ctx.fill();
    ctx.lineWidth = Math.max(1.3, d * 0.018);
    ctx.strokeStyle = 'rgba(72, 30, 44, 0.48)';
    ctx.stroke();

    // Inner silk fold crease shadow
    ctx.save();
    ctx.shadowColor = 'transparent';
    ctx.beginPath();
    ctx.moveTo(side * d * 0.08, 0);
    ctx.quadraticCurveTo(
      side * span * 0.34,
      -loopH * 0.28,
      side * span * 0.48,
      -loopH * 0.06
    );
    ctx.quadraticCurveTo(
      side * span * 0.32,
      loopH * 0.14,
      side * d * 0.08,
      d * 0.03
    );
    ctx.closePath();
    ctx.fillStyle = 'rgba(138, 42, 72, 0.28)';
    ctx.fill();

    // Silk specular ribbon highlight
    ctx.strokeStyle = 'rgba(255, 250, 252, 0.72)';
    ctx.lineWidth = Math.max(1.4, d * 0.022);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(side * span * 0.18, -loopH * 0.56);
    ctx.quadraticCurveTo(
      side * span * 0.38,
      -loopH * 0.68,
      side * span * 0.52,
      -loopH * 0.36
    );
    ctx.stroke();
    ctx.restore();
  }

  // Plump central satin knot
  ctx.save();
  ctx.shadowColor = 'rgba(42, 16, 26, 0.28)';
  ctx.shadowBlur = Math.max(3, d * 0.05);

  const knotW = d * 0.19;
  const knotH = d * 0.22;
  const knotGrad = ctx.createLinearGradient(-knotW, -knotH, knotW, knotH);
  knotGrad.addColorStop(0, '#FDE8F0');
  knotGrad.addColorStop(0.5, '#EE8FAA');
  knotGrad.addColorStop(1, '#C45B7B');

  traceRoundedRect(ctx, -knotW * 0.5, -knotH * 0.5, knotW, knotH, knotW * 0.42);
  ctx.fillStyle = knotGrad;
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, d * 0.017);
  ctx.strokeStyle = 'rgba(72, 30, 44, 0.52)';
  ctx.stroke();

  // Knot specular highlight
  ctx.fillStyle = 'rgba(255, 252, 254, 0.68)';
  ctx.beginPath();
  ctx.ellipse(-knotW * 0.12, -knotH * 0.18, knotW * 0.16, knotH * 0.12, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawCatEars(
  ctx: CanvasRenderingContext2D,
  f: FaceAnchorFrame
): void {
  const d = f.interOcularDist;
  const lift = f.faceHeight * 0.12;
  const cx = f.forehead.x + f.upX * lift;
  const cy = f.forehead.y + f.upY * lift;

  const earOffsetX = d * 0.58;
  const earW = d * 0.52;
  const earH = d * 0.56;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(f.angle);

  for (const side of [-1, 1] as const) {
    ctx.save();
    ctx.translate(side * earOffsetX, d * 0.04);
    ctx.rotate(side * 0.26);

    ctx.shadowColor = 'rgba(18, 12, 10, 0.26)';
    ctx.shadowBlur = Math.max(4, d * 0.07);
    ctx.shadowOffsetY = d * 0.03;

    // Sculpted espresso velvet outer ear
    const outerGrad = ctx.createLinearGradient(0, -earH, 0, earH * 0.12);
    outerGrad.addColorStop(0, '#1D1715');
    outerGrad.addColorStop(0.65, '#332824');
    outerGrad.addColorStop(1, '#241C1A');

    ctx.beginPath();
    ctx.moveTo(-earW * 0.52, earH * 0.08);
    ctx.quadraticCurveTo(-earW * 0.44, -earH * 0.58, 0, -earH);
    ctx.quadraticCurveTo(earW * 0.44, -earH * 0.58, earW * 0.52, earH * 0.08);
    ctx.quadraticCurveTo(0, earH * 0.22, -earW * 0.52, earH * 0.08);
    ctx.closePath();
    ctx.fillStyle = outerGrad;
    ctx.fill();

    ctx.lineWidth = Math.max(1.5, d * 0.02);
    ctx.strokeStyle = '#14100E';
    ctx.stroke();

    // Soft blush inner ear triangle
    ctx.shadowColor = 'transparent';
    const innerGrad = ctx.createLinearGradient(0, -earH * 0.72, 0, earH * 0.08);
    innerGrad.addColorStop(0, '#F9C7D6');
    innerGrad.addColorStop(0.55, '#EE9BB4');
    innerGrad.addColorStop(1, '#DA7B98');

    ctx.beginPath();
    ctx.moveTo(-earW * 0.29, earH * 0.02);
    ctx.quadraticCurveTo(-earW * 0.24, -earH * 0.42, 0, -earH * 0.72);
    ctx.quadraticCurveTo(earW * 0.24, -earH * 0.42, earW * 0.29, earH * 0.02);
    ctx.quadraticCurveTo(0, earH * 0.12, -earW * 0.29, earH * 0.02);
    ctx.closePath();
    ctx.fillStyle = innerGrad;
    ctx.fill();

    // Delicate inner fur highlight tufts
    ctx.strokeStyle = 'rgba(255, 240, 244, 0.55)';
    ctx.lineWidth = Math.max(1.2, d * 0.016);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-side * earW * 0.14, -earH * 0.04);
    ctx.lineTo(-side * earW * 0.04, -earH * 0.15);
    ctx.moveTo(-side * earW * 0.08, earH * 0.02);
    ctx.lineTo(side * earW * 0.02, -earH * 0.07);
    ctx.stroke();

    // Subtle velvet rim sheen on upper tip
    ctx.strokeStyle = 'rgba(255, 242, 234, 0.22)';
    ctx.lineWidth = Math.max(1.2, d * 0.018);
    ctx.beginPath();
    ctx.moveTo(-earW * 0.22, -earH * 0.56);
    ctx.quadraticCurveTo(-earW * 0.08, -earH * 0.84, 0, -earH * 0.94);
    ctx.stroke();

    ctx.restore();
  }

  ctx.restore();
}

// Deterministic freckle cluster offsets in normalized cheek-radius space (zero frame flicker)
const CHEEK_FRECKLES: ReadonlyArray<{ ox: number; oy: number; r: number; a: number }> = [
  { ox: -0.34, oy: -0.14, r: 0.055, a: 0.56 },
  { ox: -0.14, oy: -0.26, r: 0.045, a: 0.48 },
  { ox: 0.08, oy: -0.1, r: 0.06, a: 0.6 },
  { ox: 0.28, oy: -0.22, r: 0.042, a: 0.45 },
  { ox: -0.22, oy: 0.12, r: 0.048, a: 0.52 },
  { ox: 0.02, oy: 0.18, r: 0.055, a: 0.54 },
  { ox: 0.26, oy: 0.08, r: 0.046, a: 0.48 },
  { ox: 0.42, oy: -0.04, r: 0.038, a: 0.4 },
];

const BRIDGE_FRECKLES: ReadonlyArray<{ ox: number; oy: number; r: number; a: number }> = [
  { ox: -0.12, oy: 0.14, r: 0.017, a: 0.48 },
  { ox: -0.04, oy: 0.21, r: 0.015, a: 0.44 },
  { ox: 0.04, oy: 0.16, r: 0.018, a: 0.5 },
  { ox: 0.11, oy: 0.23, r: 0.015, a: 0.46 },
  { ox: 0.0, oy: 0.28, r: 0.014, a: 0.42 },
];

function drawRosyFreckles(
  ctx: CanvasRenderingContext2D,
  f: FaceAnchorFrame
): void {
  const d = f.interOcularDist;
  const blushR = d * 0.29;

  ctx.save();

  // Soft multi-stop radial rose blush anchored to each mapped cheek landmark
  for (const [idx, cheek] of [f.screenLeftCheek, f.screenRightCheek].entries()) {
    const side = idx === 0 ? -1 : 1;
    ctx.save();
    ctx.translate(cheek.x, cheek.y);
    ctx.rotate(f.angle);

    // Slightly wider horizontal oval flush
    ctx.save();
    ctx.scale(1.18, 0.84);
    const grad = ctx.createRadialGradient(0, 0, blushR * 0.08, 0, 0, blushR);
    grad.addColorStop(0, 'rgba(238, 114, 130, 0.36)');
    grad.addColorStop(0.52, 'rgba(242, 132, 146, 0.18)');
    grad.addColorStop(1, 'rgba(242, 132, 146, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, blushR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Delicate warm-cinnamon freckles on cheekbone
    for (const dot of CHEEK_FRECKLES) {
      ctx.fillStyle = `rgba(148, 82, 56, ${dot.a})`;
      ctx.beginPath();
      ctx.arc(
        dot.ox * blushR * side,
        dot.oy * blushR,
        Math.max(1.1, dot.r * blushR),
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    ctx.restore();
  }

  // Nose-bridge sun-kissed freckles & subtle cream shimmer dot
  ctx.save();
  ctx.translate(f.noseBridge.x, f.noseBridge.y);
  ctx.rotate(f.angle);

  for (const dot of BRIDGE_FRECKLES) {
    ctx.fillStyle = `rgba(148, 82, 56, ${dot.a})`;
    ctx.beginPath();
    ctx.arc(dot.ox * d, dot.oy * d, Math.max(1, dot.r * d), 0, Math.PI * 2);
    ctx.fill();
  }

  const sheenR = d * 0.075;
  const sheenGrad = ctx.createRadialGradient(0, d * 0.22, 0, 0, d * 0.22, sheenR);
  sheenGrad.addColorStop(0, 'rgba(255, 246, 238, 0.32)');
  sheenGrad.addColorStop(1, 'rgba(255, 246, 238, 0)');
  ctx.fillStyle = sheenGrad;
  ctx.beginPath();
  ctx.arc(0, d * 0.22, sheenR, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerR: number,
  fill: string
): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const theta = (i * Math.PI) / 4;
    const px = x + Math.cos(theta) * r;
    const py = y + Math.sin(theta) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawSparkleHalo(
  ctx: CanvasRenderingContext2D,
  f: FaceAnchorFrame
): void {
  const d = f.interOcularDist;
  const lift = f.faceHeight * 0.34;
  const cx = f.forehead.x + f.upX * lift;
  const cy = f.forehead.y + f.upY * lift;
  const rx = d * 0.66;
  const ry = d * 0.165;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(f.angle);

  // Soft golden ambient halo aura
  ctx.save();
  ctx.shadowColor = 'rgba(245, 206, 118, 0.78)';
  ctx.shadowBlur = Math.max(8, d * 0.16);

  const goldGrad = ctx.createLinearGradient(-rx, -ry, rx, ry);
  goldGrad.addColorStop(0, '#FFF5D6');
  goldGrad.addColorStop(0.28, '#E4BA68');
  goldGrad.addColorStop(0.55, '#FFF8E2');
  goldGrad.addColorStop(0.82, '#C89643');
  goldGrad.addColorStop(1, '#F6DC97');

  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.lineWidth = Math.max(3.2, d * 0.068);
  ctx.strokeStyle = goldGrad;
  ctx.stroke();
  ctx.restore();

  // Inner metallic specular highlight filament
  ctx.beginPath();
  ctx.ellipse(0, -d * 0.008, rx * 0.985, ry * 0.94, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.lineWidth = Math.max(1.2, d * 0.02);
  ctx.strokeStyle = 'rgba(255, 252, 240, 0.88)';
  ctx.stroke();

  // 5 crisp 4-point editorial star glints orbiting the halo
  const stars: ReadonlyArray<{ x: number; y: number; r: number; fill: string }> = [
    { x: -rx * 1.06, y: -ry * 0.35, r: d * 0.13, fill: '#FFF7DF' },
    { x: rx * 1.04, y: -ry * 0.55, r: d * 0.115, fill: '#FBE4A4' },
    { x: -rx * 0.42, y: -ry * 1.55, r: d * 0.085, fill: '#FFF9E8' },
    { x: rx * 0.52, y: ry * 1.48, r: d * 0.075, fill: '#F3CF7A' },
    { x: 0, y: -ry * 1.25, r: d * 0.06, fill: '#FFFDF5' },
  ];

  ctx.save();
  ctx.shadowColor = 'rgba(255, 232, 166, 0.85)';
  ctx.shadowBlur = Math.max(4, d * 0.06);
  for (const s of stars) {
    drawFourPointStar(ctx, s.x, s.y, s.r, s.r * 0.24, s.fill);
  }
  ctx.restore();

  ctx.restore();
}

function drawPixelShades(
  ctx: CanvasRenderingContext2D,
  f: FaceAnchorFrame
): void {
  const d = f.interOcularDist;
  // 16-column symmetrical 8-bit shade grid scaled cleanly to inter-ocular distance
  const u = d / 11.2;
  const originX = -8 * u;
  const originY = -2.2 * u;

  ctx.save();
  ctx.translate(f.bridgeAnchor.x, f.bridgeAnchor.y);
  ctx.rotate(f.angle);
  ctx.translate(0, d * 0.02);

  const px = (col: number, row: number, cols = 1, rows = 1, color = '#141210'): void => {
    ctx.fillStyle = color;
    ctx.fillRect(
      originX + col * u,
      originY + row * u,
      cols * u + 0.4,
      rows * u + 0.4
    );
  };

  // Subtle shadow behind pixel frame
  ctx.save();
  ctx.shadowColor = 'rgba(12, 10, 8, 0.34)';
  ctx.shadowBlur = Math.max(3, d * 0.05);
  ctx.shadowOffsetY = d * 0.03;

  // Top full brow bar (cols 0..15, row 0)
  px(0, 0, 16, 1, '#141210');
  // Left & right temple end-caps
  px(0, 1, 1, 1, '#141210');
  px(15, 1, 1, 1, '#141210');
  // Center bridge block
  px(7, 1, 2, 1, '#141210');

  // Left lens block (cols 1..6) & Right lens block (cols 9..14)
  for (const startCol of [1, 9] as const) {
    // Stepped 8-bit frame silhouette
    px(startCol, 1, 6, 2, '#141210');
    px(startCol + 1, 3, 4, 1, '#141210');
    px(startCol + 2, 4, 2, 1, '#141210');
  }
  ctx.restore();

  // Inner dark slate lens fill + crisp diagonal white 8-bit pixel shine
  for (const startCol of [1, 9] as const) {
    px(startCol + 1, 1, 4, 2, '#221F1E');
    px(startCol + 2, 3, 2, 1, '#221F1E');

    // Stair-stepped white specular pixels
    px(startCol + 1, 1, 1, 1, '#FAF6F0');
    px(startCol + 2, 2, 1, 1, '#FAF6F0');
    px(startCol + 3, 1, 1, 1, 'rgba(250, 246, 240, 0.55)');
  }

  // Champagne-brass pixel rivets on upper outer corners
  px(1, 0, 1, 1, '#C99A4E');
  px(14, 0, 1, 1, '#C99A4E');

  ctx.restore();
}

/**
 * Draws the selected AR Face Prop onto every detected face using the exact same
 * cover-crop & mirror transform as drawSourceCover. Safe no-op when propId is
 * 'none' or faces is empty.
 */
export function drawFaceProp(
  ctx: CanvasRenderingContext2D,
  propId: FacePropId,
  faces: FaceLandmarkPoint[][],
  opts: DrawFacePropOptions
): void {
  if (propId === 'none' || !faces || faces.length === 0) return;

  const metrics = computeCoverCropMetrics(opts);
  if (!metrics) return;

  for (const landmarks of faces) {
    const frame = extractFaceAnchorFrame(landmarks, metrics);
    if (!frame) continue;

    switch (propId) {
      case 'heart-shades':
        drawHeartShades(ctx, frame);
        break;
      case 'vintage-tortoise':
        drawVintageTortoise(ctx, frame);
        break;
      case 'satin-bow':
        drawSatinBow(ctx, frame);
        break;
      case 'cat-ears':
        drawCatEars(ctx, frame);
        break;
      case 'rosy-freckles':
        drawRosyFreckles(ctx, frame);
        break;
      case 'sparkle-halo':
        drawSparkleHalo(ctx, frame);
        break;
      case 'pixel-shades':
        drawPixelShades(ctx, frame);
        break;
    }
  }
}

// ─── DUO POSE GUIDES (VIEWFINDER OVERLAY ONLY) ────────────────────────────────

export interface PoseGuideDef {
  id: PoseGuideId;
  name: string;
  hint: string;
}

export const POSE_GUIDES: PoseGuideDef[] = [
  {
    id: 'none',
    name: 'None',
    hint: 'Freeform pose without alignment guide',
  },
  {
    id: 'half-heart',
    name: 'Half-Heart',
    hint: 'Curve your hand to meet your partner across the center seam',
  },
  {
    id: 'pinky-promise',
    name: 'Pinky Promise',
    hint: 'Extend your pinky toward the center line to link hands',
  },
  {
    id: 'cheers',
    name: 'Cheers',
    hint: 'Raise a cup or hand to clink right at the center star',
  },
  {
    id: 'back-to-back',
    name: 'Back-to-Back',
    hint: 'Lean shoulders inward along the center seam and glance over',
  },
];

export function getPoseGuideById(id: PoseGuideId): PoseGuideDef {
  return POSE_GUIDES.find((g) => g.id === id) ?? POSE_GUIDES[0];
}

export interface PoseGuideSvgPath {
  d: string;
  dashed?: boolean;
  strokeWidth?: number;
  opacity?: number;
}

export interface PoseGuideSvgCircle {
  cx: number;
  cy: number;
  r: number;
  dashed?: boolean;
  filled?: boolean;
  opacity?: number;
}

export interface PoseGuideMarkup {
  viewBox: string;
  label: string;
  paths: PoseGuideSvgPath[];
  circles: PoseGuideSvgCircle[];
}

/**
 * Returns normalized 0..100 SVG path/circle descriptors for translucent champagne-brass
 * Duo viewfinder guides meeting cleanly across the center x=50 seam (never baked into photos).
 */
export function getPoseGuideMarkup(guideId: PoseGuideId): PoseGuideMarkup | null {
  switch (guideId) {
    case 'none':
      return null;

    case 'half-heart':
      return {
        viewBox: '0 0 100 100',
        label: 'Half-Heart Alignment',
        paths: [
          // Center seam alignment ticks
          { d: 'M 50 18 L 50 25 M 50 78 L 50 85', dashed: false, strokeWidth: 0.7, opacity: 0.45 },
          // Left partner half-heart hand arc meeting x=50 at cleft (50,40) & tip (50,72)
          {
            d: 'M 50 40 C 44 28, 25 27, 22 43 C 20 55, 34 64, 50 72',
            dashed: true,
            strokeWidth: 1.35,
            opacity: 0.9,
          },
          // Right partner mirrored half-heart hand arc
          {
            d: 'M 50 40 C 56 28, 75 27, 78 43 C 80 55, 66 64, 50 72',
            dashed: true,
            strokeWidth: 1.35,
            opacity: 0.9,
          },
          // Subtle forearm lead-in cues
          {
            d: 'M 14 78 C 19 67, 25 60, 32 58',
            dashed: true,
            strokeWidth: 0.9,
            opacity: 0.48,
          },
          {
            d: 'M 86 78 C 81 67, 75 60, 68 58',
            dashed: true,
            strokeWidth: 0.9,
            opacity: 0.48,
          },
        ],
        circles: [
          { cx: 50, cy: 40, r: 2.1, dashed: false, filled: false, opacity: 0.92 },
          { cx: 50, cy: 72, r: 2.1, dashed: false, filled: false, opacity: 0.92 },
        ],
      };

    case 'pinky-promise':
      return {
        viewBox: '0 0 100 100',
        label: 'Pinky Promise Alignment',
        paths: [
          // Subtle center seam ticks
          { d: 'M 50 20 L 50 28 M 50 74 L 50 84', dashed: false, strokeWidth: 0.7, opacity: 0.45 },
          // Left hand & hooked pinky extending to center seam
          {
            d: 'M 10 68 C 20 64, 30 63, 39 59 C 43 56, 47 51, 50 51 C 52.5 51, 52.5 55.5, 49 56.5',
            dashed: true,
            strokeWidth: 1.35,
            opacity: 0.9,
          },
          // Right hand & mirrored hooked pinky meeting at center seam
          {
            d: 'M 90 68 C 80 64, 70 63, 61 59 C 57 56, 53 51, 50 51 C 47.5 51, 47.5 55.5, 51 56.5',
            dashed: true,
            strokeWidth: 1.35,
            opacity: 0.9,
          },
          // Subtle curled fist knuckles
          {
            d: 'M 31 61 C 32 54, 38 53, 40 57',
            dashed: true,
            strokeWidth: 0.85,
            opacity: 0.5,
          },
          {
            d: 'M 69 61 C 68 54, 62 53, 60 57',
            dashed: true,
            strokeWidth: 0.85,
            opacity: 0.5,
          },
        ],
        circles: [
          { cx: 50, cy: 53.5, r: 4.5, dashed: true, filled: false, opacity: 0.75 },
          { cx: 50, cy: 53.5, r: 1.3, dashed: false, filled: true, opacity: 0.92 },
        ],
      };

    case 'cheers':
      return {
        viewBox: '0 0 100 100',
        label: 'Cheers Alignment',
        paths: [
          // Left tilted glass leaning toward center seam
          {
            d: 'M 28 50 L 42 44 L 46 61 C 44 65, 35 68, 31 65 Z',
            dashed: true,
            strokeWidth: 1.3,
            opacity: 0.88,
          },
          { d: 'M 36 66 L 31 79', dashed: true, strokeWidth: 1.05, opacity: 0.65 },
          // Right mirrored tilted glass leaning toward center seam
          {
            d: 'M 72 50 L 58 44 L 54 61 C 56 65, 65 68, 69 65 Z',
            dashed: true,
            strokeWidth: 1.3,
            opacity: 0.88,
          },
          { d: 'M 64 66 L 69 79', dashed: true, strokeWidth: 1.05, opacity: 0.65 },
          // Center-seam clink starburst at (50, 41)
          {
            d: 'M 50 31 L 50 37 M 50 45 L 50 51 M 42 41 L 46.5 41 M 53.5 41 L 58 41 M 44.5 35.5 L 47.5 38.5 M 55.5 35.5 L 52.5 38.5',
            dashed: false,
            strokeWidth: 1.1,
            opacity: 0.92,
          },
        ],
        circles: [
          { cx: 50, cy: 41, r: 1.6, dashed: false, filled: true, opacity: 0.92 },
          { cx: 45, cy: 32, r: 0.9, dashed: false, filled: true, opacity: 0.65 },
          { cx: 55, cy: 32, r: 0.9, dashed: false, filled: true, opacity: 0.65 },
        ],
      };

    case 'back-to-back':
      return {
        viewBox: '0 0 100 100',
        label: 'Back-to-Back Alignment',
        paths: [
          // Center spine seam alignment line
          { d: 'M 50 24 L 50 88', dashed: true, strokeWidth: 0.9, opacity: 0.55 },
          // Left partner back & shoulder silhouette leaning toward center seam
          {
            d: 'M 47.5 46 C 48.5 56, 48.5 70, 47.5 88',
            dashed: true,
            strokeWidth: 1.35,
            opacity: 0.9,
          },
          {
            d: 'M 47.5 46 C 39 45, 29 48, 22 57 C 19 63, 18 74, 18 88',
            dashed: true,
            strokeWidth: 1.25,
            opacity: 0.82,
          },
          // Right partner mirrored back & shoulder silhouette
          {
            d: 'M 52.5 46 C 51.5 56, 51.5 70, 52.5 88',
            dashed: true,
            strokeWidth: 1.35,
            opacity: 0.9,
          },
          {
            d: 'M 52.5 46 C 61 45, 71 48, 78 57 C 81 63, 82 74, 82 88',
            dashed: true,
            strokeWidth: 1.25,
            opacity: 0.82,
          },
        ],
        circles: [
          { cx: 38, cy: 33, r: 9.2, dashed: true, filled: false, opacity: 0.86 },
          { cx: 62, cy: 33, r: 9.2, dashed: true, filled: false, opacity: 0.86 },
          { cx: 50, cy: 56, r: 1.8, dashed: false, filled: true, opacity: 0.88 },
        ],
      };
  }
}
