export type CameraFacingMode = 'user' | 'environment';

export type CameraErrorKind =
  | 'permission-denied'
  | 'not-found'
  | 'in-use'
  | 'insecure-context'
  | 'unsupported'
  | 'unknown';

export interface ClassifiedCameraError {
  kind: CameraErrorKind;
  message: string;
}

const CAMERA_ERROR_TITLES: Record<CameraErrorKind, string> = {
  'permission-denied': 'Camera permission blocked',
  'not-found': 'No camera found',
  'in-use': 'Camera is busy',
  'insecure-context': 'HTTPS required for camera',
  unsupported: 'Camera unavailable',
  unknown: 'Unable to start camera',
};

export function getCameraErrorTitle(
  kind: CameraErrorKind | null | undefined
): string {
  return kind ? CAMERA_ERROR_TITLES[kind] : CAMERA_ERROR_TITLES.unknown;
}

export interface CameraStreamOptions {
  deviceId?: string;
  facingMode?: CameraFacingMode;
  audio?: boolean;
  /** When true (explicit camera switch), avoid silently falling back to an unrelated default camera. */
  strictTarget?: boolean;
}

export interface CaptureFrameOptions {
  width: number;
  height: number;
  mirror?: boolean;
  filterCss?: string;
  quality?: number;
}

const BACK_CAMERA_RE = /\b(back|rear|environment|world)\b/i;
const FRONT_CAMERA_RE = /\b(front|user|selfie|facetime|integrated)\b/i;
const SECONDARY_LENS_RE = /\b(macro|depth|tele|telephoto|ultra|ir|infrared|mono|tof)\b/i;
const PERMISSION_DENIED_NAMES = new Set([
  'NotAllowedError',
  'PermissionDeniedError',
  'SecurityError',
]);
const NOT_FOUND_NAMES = new Set(['NotFoundError', 'DevicesNotFoundError']);
const IN_USE_NAMES = new Set([
  'NotReadableError',
  'TrackStartError',
  'AbortError',
]);

export function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err && typeof err.name === 'string' ? err.name : '';
  if (PERMISSION_DENIED_NAMES.has(name)) return true;
  const msg =
    'message' in err && typeof err.message === 'string' ? err.message : '';
  return /permission denied|not allowed/i.test(msg);
}

/**
 * Classifies a camera startup failure into a clear user-facing kind, title, and message.
 */
export function classifyCameraError(
  err: unknown,
  opts: { isSecureContext?: boolean; fallbackMessage?: string } = {}
): ClassifiedCameraError {
  const isSecure =
    opts.isSecureContext ??
    (typeof window !== 'undefined' ? window.isSecureContext : true);

  if (!isSecure) {
    return {
      kind: 'insecure-context',
      message:
        'Browsers block camera access on insecure HTTP pages. Open Koma over HTTPS or localhost.',
    };
  }

  const name =
    err && typeof err === 'object' && 'name' in err && typeof err.name === 'string'
      ? err.name
      : '';
  const rawMsg =
    err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
      ? err.message
      : '';

  if (/not supported/i.test(rawMsg)) {
    return {
      kind: 'unsupported',
      message:
        'Camera access is not supported in this browser. Try Chrome, Safari, or upload photos instead.',
    };
  }

  if (isPermissionDeniedError(err)) {
    return {
      kind: 'permission-denied',
      message:
        opts.fallbackMessage ||
        'Your browser blocked camera access for this site.',
    };
  }

  if (NOT_FOUND_NAMES.has(name)) {
    return {
      kind: 'not-found',
      message:
        'No camera was detected on this device. Connect a webcam or upload photos instead.',
    };
  }

  if (IN_USE_NAMES.has(name)) {
    return {
      kind: 'in-use',
      message:
        'Another app or browser tab is using your camera. Close it and tap Retry Camera.',
    };
  }

  return {
    kind: 'unknown',
    message:
      rawMsg ||
      opts.fallbackMessage ||
      'Unable to start camera stream. Tap Retry Camera to try again.',
  };
}

/**
 * Returns browser-tailored steps to re-enable a blocked camera permission.
 */
export function getCameraUnblockHint(userAgent?: string): string {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');

  if (/iPhone|iPad|iPod/i.test(ua)) {
    return 'Tap aA (or the page menu) in the address bar → Website Settings → Camera → Allow, then tap Reload.';
  }
  if (/Android/i.test(ua)) {
    return 'Tap the site settings icon next to the address bar → Permissions → Camera → Allow, then tap Retry.';
  }
  if (/Firefox/i.test(ua)) {
    return 'Click the crossed-out camera icon in the address bar to clear the block, then click Retry Camera.';
  }
  if (/Safari/i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua)) {
    return 'Open Safari → Settings for This Website → Camera → Allow, then click Retry or Reload.';
  }
  return 'Click the site settings icon on the left of the address bar → allow Camera (or Reset permission). Koma will reconnect automatically.';
}

/**
 * Safely queries the browser Permissions API for camera status.
 * Returns null on browsers that do not support camera permission queries.
 */
export async function queryCameraPermission(): Promise<PermissionStatus | null> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.permissions ||
    typeof navigator.permissions.query !== 'function'
  ) {
    return null;
  }
  try {
    return await navigator.permissions.query({
      name: 'camera' as PermissionName,
    });
  } catch {
    return null;
  }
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
 * Builds ordered getUserMedia constraint candidates for either initial startup
 * or a strict user-initiated camera switch.
 */
export function buildCameraConstraintCandidates(
  opts: CameraStreamOptions = {}
): MediaStreamConstraints[] {
  const wantAudio = Boolean(opts.audio);
  const strict = Boolean(opts.strictTarget);
  const facing: CameraFacingMode = opts.facingMode ?? 'user';
  const videoBase: MediaTrackConstraints = {
    width: { ideal: 1280 },
    height: { ideal: 960 },
  };

  const candidates: MediaStreamConstraints[] = [];

  if (opts.deviceId) {
    const exactId = { deviceId: { exact: opts.deviceId } };
    candidates.push({ video: { ...videoBase, ...exactId }, audio: wantAudio });
    candidates.push({ video: exactId, audio: wantAudio });

    if (wantAudio) {
      candidates.push({ video: { ...videoBase, ...exactId }, audio: false });
      candidates.push({ video: exactId, audio: false });
    }

    if (!strict) {
      candidates.push({
        video: { ...videoBase, deviceId: { ideal: opts.deviceId } },
        audio: false,
      });
      candidates.push({ video: true, audio: false });
    }
    return candidates;
  }

  if (strict) {
    const exactFacing = { facingMode: { exact: facing } };
    candidates.push({
      video: { ...videoBase, ...exactFacing },
      audio: wantAudio,
    });
    candidates.push({ video: exactFacing, audio: wantAudio });

    if (wantAudio) {
      candidates.push({
        video: { ...videoBase, ...exactFacing },
        audio: false,
      });
      candidates.push({ video: exactFacing, audio: false });
    }
    return candidates;
  }

  candidates.push({
    video: { ...videoBase, facingMode: facing },
    audio: wantAudio,
  });

  if (wantAudio) {
    candidates.push({
      video: { ...videoBase, facingMode: facing },
      audio: false,
    });
  }

  candidates.push({ video: true, audio: false });
  return candidates;
}

/**
 * Starts a local camera MediaStream targeting ideal 1280x960 with graceful fallbacks
 * while honoring explicit camera targets when strictTarget is set.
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

  const candidates = buildCameraConstraintCandidates(opts);

  let lastError: unknown;
  for (const constraints of candidates) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      // Stop hammering getUserMedia once a video-only request is rejected by permission/security policy.
      if (!constraints.audio && isPermissionDeniedError(err)) {
        break;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to start camera stream.');
}

/**
 * Detects whether an active video track is front-facing ('user') or rear-facing ('environment').
 */
export function detectTrackFacingMode(
  track: MediaStreamTrack | null | undefined,
  devices: MediaDeviceInfo[] = []
): CameraFacingMode | null {
  if (!track) return null;

  const settings =
    typeof track.getSettings === 'function' ? track.getSettings() : undefined;
  const rawFacing = settings?.facingMode;
  if (rawFacing === 'environment' || rawFacing === 'user') {
    return rawFacing;
  }

  const deviceLabel = settings?.deviceId
    ? devices.find((d) => d.deviceId === settings.deviceId)?.label
    : undefined;
  const label = `${track.label || ''} ${deviceLabel || ''}`.trim();
  if (!label) return null;

  if (BACK_CAMERA_RE.test(label)) return 'environment';
  if (FRONT_CAMERA_RE.test(label)) return 'user';
  return null;
}

/**
 * Picks the best available camera matching the requested facing mode,
 * preferring primary lenses over macro/depth/telephoto sensors on multi-lens phones.
 */
export function pickDeviceForFacing(
  devices: MediaDeviceInfo[],
  target: CameraFacingMode,
  excludeDeviceId?: string
): MediaDeviceInfo | null {
  const candidates = devices.filter(
    (d) => d.deviceId && d.deviceId !== excludeDeviceId
  );
  if (candidates.length === 0) return null;

  const re = target === 'environment' ? BACK_CAMERA_RE : FRONT_CAMERA_RE;
  const labeledMatches = candidates.filter((d) => re.test(d.label || ''));
  if (labeledMatches.length > 0) {
    const primary = labeledMatches.find(
      (d) => !SECONDARY_LENS_RE.test(d.label || '')
    );
    return primary ?? labeledMatches[0];
  }

  // Only match cameras explicitly labeled for the requested facing direction
  return null;
}

/**
 * Cycles round-robin to the next available camera device (for multi-webcam desktops
 * or unlabeled devices where facingMode constraints do not apply).
 */
export function pickNextCameraDevice(
  devices: MediaDeviceInfo[],
  currentDeviceId?: string
): MediaDeviceInfo | null {
  const selectable = devices.filter((d) => d.deviceId.length > 0);
  if (selectable.length < 2) return null;

  const idx = currentDeviceId
    ? selectable.findIndex((d) => d.deviceId === currentDeviceId)
    : -1;
  return selectable[(idx + 1) % selectable.length];
}

/**
 * Stops only video tracks in a stream (preserving live audio tracks during Duo camera switches).
 */
export function stopVideoTracks(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getVideoTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore tracks already ended by the browser
    }
  }
}

/**
 * Brief delay after stopping mobile video tracks so the OS camera HAL releases the sensor
 * before opening the opposite lens.
 */
export function waitForCameraRelease(ms = 80): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export type CameraSwitchTarget =
  | { kind: 'default' }
  | { kind: 'facing'; facingMode: CameraFacingMode };

export interface SwitchCameraParams {
  target: CameraSwitchTarget;
  prevStream: MediaStream | null;
  prevDeviceId?: string;
  prevFacingMode: CameraFacingMode;
  knownDevices?: MediaDeviceInfo[];
  wantAudio: boolean;
  releaseDelayMs?: number;
  isCancelled?: () => boolean;
}

export interface SwitchCameraResult {
  stream: MediaStream;
  recovered: boolean;
  switchError: string | null;
  hintFacing?: CameraFacingMode;
}

function combineVideoWithAudio(
  opened: MediaStream,
  liveAudioTracks: MediaStreamTrack[]
): MediaStream {
  if (liveAudioTracks.length === 0) return opened;
  for (const extraAudio of opened.getAudioTracks()) {
    try {
      extraAudio.stop();
    } catch {
      // Ignore tracks already ended by the browser
    }
  }
  return new MediaStream([...opened.getVideoTracks(), ...liveAudioTracks]);
}

/**
 * Orchestrates starting or switching a booth camera:
 * - stops existing video tracks first (and waits briefly) so mobile hardware releases the sensor
 * - preserves live Duo audio tracks without re-requesting microphone access on camera flips
 * - falls back across exact facingMode -> labeled deviceId -> verified non-exact facingMode
 * - auto-recovers the previous camera with an inline error message if an explicit switch fails
 */
export async function switchBoothCameraStream({
  target,
  prevStream,
  prevDeviceId,
  prevFacingMode,
  knownDevices = [],
  wantAudio,
  releaseDelayMs = 80,
  isCancelled,
}: SwitchCameraParams): Promise<SwitchCameraResult | null> {
  const liveAudioTracks = wantAudio
    ? (prevStream?.getAudioTracks().filter((t) => t.readyState === 'live') ?? [])
    : [];
  const hadVideo = Boolean(prevStream?.getVideoTracks().length);
  const isExplicitSwitch = target.kind !== 'default' && hadVideo;

  if (hadVideo) {
    stopVideoTracks(prevStream);
    if (releaseDelayMs > 0) {
      await waitForCameraRelease(releaseDelayMs);
    }
  }
  if (isCancelled?.()) return null;

  // Never re-request microphone on an explicit camera flip (live audio is preserved or toggled lazily via toggleMic).
  const needAudio = wantAudio && !isExplicitSwitch && liveAudioTracks.length === 0;

  const acquire = async (): Promise<{
    stream: MediaStream;
    hintFacing?: CameraFacingMode;
  }> => {
    if (target.kind === 'facing') {
      try {
        return {
          stream: await startCameraStream({
            facingMode: target.facingMode,
            audio: needAudio,
            strictTarget: true,
          }),
          hintFacing: target.facingMode,
        };
      } catch (facingErr) {
        const devices =
          knownDevices.length > 0 ? knownDevices : await listVideoDevices();
        const matched = pickDeviceForFacing(
          devices,
          target.facingMode,
          prevDeviceId
        );
        if (matched) {
          try {
            return {
              stream: await startCameraStream({
                deviceId: matched.deviceId,
                audio: needAudio,
                strictTarget: true,
              }),
              hintFacing: target.facingMode,
            };
          } catch {
            // Fall through to verified non-exact facingMode attempt below
          }
        }

        // Fallback for Android WebViews / non-English phones that reject exact facingMode:
        // try non-exact facingMode and verify the browser actually switched lenses.
        if (
          typeof navigator !== 'undefined' &&
          navigator.mediaDevices &&
          typeof navigator.mediaDevices.getUserMedia === 'function'
        ) {
          try {
            const candidate = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: target.facingMode },
              audio: needAudio,
            });
            const track = candidate.getVideoTracks()[0];
            const openedId = track?.getSettings?.()?.deviceId;
            const openedFacing = detectTrackFacingMode(track, devices);
            const capsFacing =
              typeof track?.getCapabilities === 'function'
                ? track.getCapabilities()?.facingMode
                : undefined;
            const supportsTargetFacing =
              openedFacing === target.facingMode ||
              (Array.isArray(capsFacing) &&
                capsFacing.includes(target.facingMode));
            const wrongFacing =
              openedFacing !== null && openedFacing !== target.facingMode;
            const confirmedDifferent =
              !wrongFacing &&
              (supportsTargetFacing ||
                (Boolean(prevDeviceId) &&
                  Boolean(openedId) &&
                  openedId !== prevDeviceId));
            if (confirmedDifferent) {
              return {
                stream: candidate,
                hintFacing: supportsTargetFacing ? target.facingMode : undefined,
              };
            }
            stopMediaStream(candidate);
          } catch {
            // Fall through to round-robin desktop camera cycling below
          }
        }

        // Fallback for multi-webcam desktops (no rear camera): cycle to the next device
        // without setting hintFacing so front-facing desktop webcams stay mirrored.
        const nextDevice = pickNextCameraDevice(devices, prevDeviceId);
        if (nextDevice) {
          return {
            stream: await startCameraStream({
              deviceId: nextDevice.deviceId,
              audio: needAudio,
              strictTarget: true,
            }),
            hintFacing: undefined,
          };
        }

        throw facingErr;
      }
    }

    return {
      stream: await startCameraStream({
        facingMode: prevFacingMode,
        audio: needAudio,
        strictTarget: false,
      }),
    };
  };

  try {
    const { stream: opened, hintFacing } = await acquire();
    if (isCancelled?.()) {
      stopMediaStream(opened);
      return null;
    }
    return {
      stream: combineVideoWithAudio(opened, liveAudioTracks),
      recovered: false,
      switchError: null,
      hintFacing,
    };
  } catch (err) {
    if (isCancelled?.()) return null;

    if (isExplicitSwitch) {
      try {
        const recovered = await startCameraStream({
          deviceId: prevDeviceId,
          facingMode: prevFacingMode,
          audio: false,
          strictTarget: false,
        });
        if (isCancelled?.()) {
          stopMediaStream(recovered);
          return null;
        }
        return {
          stream: combineVideoWithAudio(recovered, liveAudioTracks),
          recovered: true,
          switchError:
            "Couldn't open that camera — switched back to your previous camera.",
          hintFacing: prevFacingMode,
        };
      } catch {
        // Fall through to fatal error if recovery also fails
      }
    }

    for (const track of liveAudioTracks) {
      try {
        track.stop();
      } catch {
        // Ignore tracks already ended by the browser
      }
    }
    throw err;
  }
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
