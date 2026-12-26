import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import {
  drawFrameBackground,
  getFilterById,
  getFrameThemeById,
} from '@/lib/presets';
import { getStickerById, loadStickerImage } from '@/lib/stickers';
import {
  getRequiredShotCount,
  type CaptionFontId,
  type CapturedShot,
  type DoodleStroke,
  type EditorState,
  type LayoutId,
} from '@/types/booth';

export interface SlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutSpec {
  width: number;
  height: number;
  padding: number;
  gap: number;
  footerHeight: number;
  slots: SlotRect[];
}

export interface LockscreenGeometry {
  width: number;
  height: number;
  safeTopHeight: number;
  stripRect: SlotRect;
}

export interface CutMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PrintSheet4x6Geometry {
  width: number;
  height: number;
  strips: [SlotRect, SlotRect];
  cutMarks: CutMark[];
}

export interface RenderStripOptions {
  scale?: number;
  liveFrameIndex?: number;
  selectedIndices?: number[];
  shouldCancel?: () => boolean;
}

export function getLayoutSpec(layout: LayoutId): LayoutSpec {
  switch (layout) {
    case 'strip-1x4': {
      const width = 1200;
      const height = 3600;
      const padding = 72;
      const gap = 44;
      const footerHeight = 332;
      const w = width - padding * 2; // 1056
      const h = Math.floor((height - padding - footerHeight - gap * 3) / 4); // 766
      const slots: SlotRect[] = Array.from({ length: 4 }, (_, i) => ({
        x: padding,
        y: padding + i * (h + gap),
        w,
        h,
      }));
      return { width, height, padding, gap, footerHeight, slots };
    }

    case 'grid-2x2': {
      const width = 2400;
      const height = 2400;
      const padding = 96;
      const gap = 56;
      const footerHeight = 280;
      const w = Math.floor((width - padding * 2 - gap) / 2); // 1076
      const h = Math.floor((height - padding - footerHeight - gap) / 2); // 984
      const slots: SlotRect[] = [
        { x: padding, y: padding, w, h },
        { x: padding + w + gap, y: padding, w, h },
        { x: padding, y: padding + h + gap, w, h },
        { x: padding + w + gap, y: padding + h + gap, w, h },
      ];
      return { width, height, padding, gap, footerHeight, slots };
    }

    case 'strip-1x3': {
      const width = 1200;
      const height = 2800;
      const padding = 72;
      const gap = 48;
      const footerHeight = 322;
      const w = width - padding * 2; // 1056
      const h = Math.floor((height - padding - footerHeight - gap * 2) / 3); // 770
      const slots: SlotRect[] = Array.from({ length: 3 }, (_, i) => ({
        x: padding,
        y: padding + i * (h + gap),
        w,
        h,
      }));
      return { width, height, padding, gap, footerHeight, slots };
    }

    case 'polaroid-1x1': {
      const width = 1600;
      const height = 2000;
      const padding = 100;
      const gap = 0;
      const footerHeight = 420;
      const w = width - padding * 2; // 1400
      const h = height - padding - footerHeight; // 1480
      return {
        width,
        height,
        padding,
        gap,
        footerHeight,
        slots: [{ x: padding, y: padding, w, h }],
      };
    }
  }
}

export function getActiveShots(
  shots: CapturedShot[],
  selectedIndices: number[],
  layout: LayoutId
): CapturedShot[] {
  const needed = getRequiredShotCount(layout);
  if (shots.length === 0 || needed <= 0) return [];

  if (selectedIndices.length > 0) {
    const byIndex = new Map<number, CapturedShot>();
    for (const shot of shots) {
      byIndex.set(shot.index, shot);
    }

    const picked: CapturedShot[] = [];
    const seenIds = new Set<string>();
    for (const idx of selectedIndices) {
      const match = byIndex.get(idx) ?? shots[idx];
      if (match && !seenIds.has(match.id)) {
        seenIds.add(match.id);
        picked.push(match);
        if (picked.length >= needed) break;
      }
    }
    if (picked.length > 0) return picked;
  }

  return shots.slice(0, needed);
}

/**
 * Pure geometry solver for 1170x2532 phone lockscreen wallpaper with top 24% clock safe-zone.
 */
export function getLockscreenGeometry(layout: LayoutId): LockscreenGeometry {
  const width = 1170;
  const height = 2532;
  const safeTopHeight = Math.round(height * 0.24); // 608px
  const spec = getLayoutSpec(layout);

  const marginX = 96;
  const marginTop = safeTopHeight + 48;
  const marginBottom = 132;
  const availW = width - marginX * 2;
  const availH = height - marginTop - marginBottom;

  const scale = Math.min(availW / spec.width, availH / spec.height);
  const w = Math.round(spec.width * scale);
  const h = Math.round(spec.height * scale);
  const x = Math.round((width - w) / 2);
  const y = Math.round(marginTop + (availH - h) / 2);

  return {
    width,
    height,
    safeTopHeight,
    stripRect: { x, y, w, h },
  };
}

/**
 * Pure geometry solver for 1200x1800 (4x6" @ 300 DPI) dual-strip print sheet with cut marks.
 */
export function getPrintSheet4x6Geometry(layout: LayoutId): PrintSheet4x6Geometry {
  const width = 1200;
  const height = 1800;
  const spec = getLayoutSpec(layout);

  const outerPadX = 36;
  const outerPadY = 48;
  const centerGutter = 36;
  const halfAvailW = Math.floor((width - outerPadX * 2 - centerGutter) / 2);
  const availH = height - outerPadY * 2;

  const scale = Math.min(halfAvailW / spec.width, availH / spec.height);
  const w = Math.round(spec.width * scale);
  const h = Math.round(spec.height * scale);
  const y = Math.round((height - h) / 2);

  const leftX = Math.round(width / 2 - centerGutter / 2 - w);
  const rightX = Math.round(width / 2 + centerGutter / 2);
  const centerX = Math.round(width / 2);

  const tick = 22;
  const cutMarks: CutMark[] = [
    // Center vertical cut guide (top & bottom)
    { x1: centerX, y1: 10, x2: centerX, y2: Math.max(24, y - 8) },
    { x1: centerX, y1: Math.min(height - 24, y + h + 8), x2: centerX, y2: height - 10 },
    // Outer horizontal crop ticks aligned with strip top & bottom
    { x1: 8, y1: y, x2: 8 + tick, y2: y },
    { x1: width - 8 - tick, y1: y, x2: width - 8, y2: y },
    { x1: 8, y1: y + h, x2: 8 + tick, y2: y + h },
    { x1: width - 8 - tick, y1: y + h, x2: width - 8, y2: y + h },
  ];

  return {
    width,
    height,
    strips: [
      { x: leftX, y, w, h },
      { x: rightX, y, w, h },
    ],
    cutMarks,
  };
}

// ─── IMAGE & GRAIN CACHES ─────────────────────────────────────────────────────

const MAX_IMAGE_CACHE = 64;
const imageCache = new Map<string, HTMLImageElement>();

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src || typeof window === 'undefined') return Promise.resolve(null);
  const cached = imageCache.get(src);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (imageCache.size >= MAX_IMAGE_CACHE) {
        const oldestKey = imageCache.keys().next().value;
        if (oldestKey !== undefined) imageCache.delete(oldestKey);
      }
      imageCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

let grainTileCanvas: HTMLCanvasElement | null = null;

function getDeterministicGrainTile(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (grainTileCanvas) return grainTileCanvas;

  const size = 128;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const ctx = tile.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 133791;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < size * size; i++) {
    const v = Math.floor(nextRand() * 255);
    const idx = i * 4;
    data[idx] = v;
    data[idx + 1] = v;
    data[idx + 2] = v;
    data[idx + 3] = 255;
  }

  ctx.putImageData(img, 0, 0);
  grainTileCanvas = tile;
  return tile;
}

function drawImageCoverRect(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (srcW <= 0 || srcH <= 0 || dw <= 0 || dh <= 0) return;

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

function resolveCaptionFontFamily(captionFont: CaptionFontId): string {
  const readVar = (varName: string): string | null => {
    if (typeof window === 'undefined') return null;
    const raw = getComputedStyle(document.documentElement)
      .getPropertyValue(varName)
      .trim();
    return raw.length > 0 ? raw : null;
  };

  switch (captionFont) {
    case 'serif': {
      const loaded = readVar('--font-fraunces');
      return loaded
        ? `${loaded}, Georgia, "Times New Roman", serif`
        : 'Georgia, "Times New Roman", serif';
    }
    case 'handwritten': {
      const loaded = readVar('--font-caveat');
      return loaded ? `${loaded}, cursive` : 'cursive';
    }
    case 'mono': {
      const loaded = readVar('--font-jetbrains-mono');
      return loaded
        ? `${loaded}, ui-monospace, SFMono-Regular, monospace`
        : 'ui-monospace, SFMono-Regular, monospace';
    }
  }
}

function drawDoodleStroke(
  ctx: CanvasRenderingContext2D,
  stroke: DoodleStroke,
  width: number,
  height: number
): void {
  const pts = stroke.points;
  if (pts.length === 0) return;

  const lineWidth = Math.max(2, stroke.size * (width / 600));

  const tracePath = () => {
    ctx.beginPath();
    const x0 = pts[0].x * width;
    const y0 = pts[0].y * height;
    if (pts.length === 1) {
      ctx.arc(x0, y0, lineWidth * 0.5, 0, Math.PI * 2);
      return;
    }
    ctx.moveTo(x0, y0);
    for (let i = 1; i < pts.length - 1; i++) {
      const cx = pts[i].x * width;
      const cy = pts[i].y * height;
      const nx = pts[i + 1].x * width;
      const ny = pts[i + 1].y * height;
      ctx.quadraticCurveTo(cx, cy, (cx + nx) / 2, (cy + ny) / 2);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x * width, last.y * height);
  };

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (stroke.mode === 'neon') {
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineWidth = lineWidth * 1.15;
    ctx.shadowColor = stroke.color;
    ctx.shadowBlur = lineWidth * 2.2;
    ctx.globalAlpha = 0.88;
    tracePath();
    if (pts.length === 1) ctx.fill();
    else ctx.stroke();

    // Bright hot core for authentic neon tube appearance
    ctx.shadowBlur = lineWidth * 0.6;
    ctx.strokeStyle = '#FFFFFF';
    ctx.fillStyle = '#FFFFFF';
    ctx.lineWidth = lineWidth * 0.42;
    ctx.globalAlpha = 0.78;
    tracePath();
    if (pts.length === 1) ctx.fill();
    else ctx.stroke();
  } else {
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineWidth = lineWidth;
    tracePath();
    if (pts.length === 1) ctx.fill();
    else ctx.stroke();
  }

  ctx.restore();
}

function pickFrameAt(
  frames: string[] | undefined,
  index: number | undefined
): string | undefined {
  if (index === undefined || !Array.isArray(frames) || frames.length === 0) {
    return undefined;
  }
  return frames[((index % frames.length) + frames.length) % frames.length];
}

export function getShotSourcesForRender(
  shot: CapturedShot,
  liveFrameIndex?: number
): { isDuo: boolean; primaryUrl: string; rightUrl?: string } {
  if (shot.leftDataUrl && shot.rightDataUrl) {
    const leftLive = pickFrameAt(shot.leftLiveFrames, liveFrameIndex);
    const rightLive = pickFrameAt(shot.rightLiveFrames, liveFrameIndex);
    return {
      isDuo: true,
      primaryUrl: leftLive ?? shot.leftDataUrl,
      rightUrl: rightLive ?? shot.rightDataUrl,
    };
  }

  const soloLive = pickFrameAt(shot.liveFrames, liveFrameIndex);
  return {
    isDuo: false,
    primaryUrl: soloLive ?? shot.dataUrl,
  };
}

/**
 * Deterministic high-resolution Canvas 2D strip renderer used by live preview,
 * HD PNG, Phone Lockscreen, 4x6 Print Sheet, Animated GIF, and Live WebM.
 */
export async function renderStripToCanvas(
  canvas: HTMLCanvasElement,
  editor: EditorState,
  shots: CapturedShot[],
  opts: RenderStripOptions = {}
): Promise<void> {
  const spec = getLayoutSpec(editor.layout);
  const scale = opts.scale && opts.scale > 0 ? opts.scale : 1;
  const targetW = Math.max(1, Math.round(spec.width * scale));
  const targetH = Math.max(1, Math.round(spec.height * scale));

  const theme = getFrameThemeById(editor.frameTheme);
  const filter = getFilterById(editor.filter);
  const activeShots = getActiveShots(
    shots,
    opts.selectedIndices ?? [],
    editor.layout
  );

  // Preload all needed photo frames and sticker images concurrently
  const slotDescriptors = spec.slots.map((_, idx) => {
    const shot = activeShots[idx];
    return shot ? getShotSourcesForRender(shot, opts.liveFrameIndex) : null;
  });

  const [loadedSlots, loadedStickers] = await Promise.all([
    Promise.all(
      slotDescriptors.map(async (desc) => {
        if (!desc) return null;
        const [primary, right] = await Promise.all([
          loadImage(desc.primaryUrl),
          desc.rightUrl ? loadImage(desc.rightUrl) : Promise.resolve(null),
        ]);
        return { isDuo: desc.isDuo, primary, right };
      })
    ),
    Promise.all(
      editor.stickers.map(async (st) => ({
        instance: st,
        def: getStickerById(st.stickerId),
        img: await loadStickerImage(st.stickerId),
      }))
    ),
  ]);

  if (opts.shouldCancel?.()) return;

  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  // 1. Frame theme background
  drawFrameBackground(
    ctx,
    spec.width,
    spec.height,
    theme,
    editor.customFrameColor
  );

  // 2. Photo slots with filter, overlay tint, vignette & deterministic grain
  const grainStrength = Math.min(
    1,
    (editor.grain ? 0.3 : 0) + filter.grainAmount * 0.7
  );
  const grainTile = grainStrength > 0 ? getDeterministicGrainTile() : null;
  const grainPattern = grainTile ? ctx.createPattern(grainTile, 'repeat') : null;

  spec.slots.forEach((slot, idx) => {
    const loaded = loadedSlots[idx];
    ctx.save();
    ctx.beginPath();
    ctx.rect(slot.x, slot.y, slot.w, slot.h);
    ctx.clip();

    // Neutral darkroom backing behind each photo frame
    ctx.fillStyle = '#1D1916';
    ctx.fillRect(slot.x, slot.y, slot.w, slot.h);

    if (loaded) {
      ctx.save();
      if (filter.cssFilter && filter.cssFilter !== 'none') {
        ctx.filter = filter.cssFilter;
      }

      if (loaded.isDuo && loaded.primary && loaded.right) {
        const halfW = Math.floor(slot.w / 2);
        drawImageCoverRect(ctx, loaded.primary, slot.x, slot.y, halfW, slot.h);
        drawImageCoverRect(
          ctx,
          loaded.right,
          slot.x + halfW,
          slot.y,
          slot.w - halfW,
          slot.h
        );
      } else if (loaded.primary) {
        drawImageCoverRect(ctx, loaded.primary, slot.x, slot.y, slot.w, slot.h);
      }
      ctx.restore();

      // Subtle color grade tint overlay
      if (filter.overlayColor) {
        ctx.fillStyle = filter.overlayColor;
        ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
      }

      // Soft analog lens vignette
      if (filter.vignette > 0) {
        const cx = slot.x + slot.w / 2;
        const cy = slot.y + slot.h / 2;
        const innerR = Math.min(slot.w, slot.h) * 0.34;
        const outerR = Math.hypot(slot.w, slot.h) * 0.56;
        const vig = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, `rgba(12, 10, 8, ${(filter.vignette * 0.72).toFixed(3)})`);
        ctx.fillStyle = vig;
        ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
      }

      // Deterministic tactile film grain
      if (grainPattern && grainStrength > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = grainStrength * 0.28;
        ctx.fillStyle = grainPattern;
        ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
        ctx.restore();
      }
    }

    ctx.restore();

    // Subtle crisp frame inset border
    ctx.save();
    ctx.strokeStyle = 'rgba(24, 21, 18, 0.14)';
    ctx.lineWidth = Math.max(2, spec.width * 0.002);
    ctx.strokeRect(slot.x, slot.y, slot.w, slot.h);
    ctx.restore();
  });

  // 3. Freehand doodles (normalized 0..1)
  for (const stroke of editor.doodles) {
    drawDoodleStroke(ctx, stroke, spec.width, spec.height);
  }

  // 4. Vector stickers (normalized x/y, scale, rotation in degrees)
  const baseUnit = Math.min(spec.width, spec.height);
  for (const { instance, def, img } of loadedStickers) {
    if (!img) continue;
    const aspect = def?.aspect ?? (img.naturalWidth / Math.max(1, img.naturalHeight));
    const drawW = baseUnit * 0.22 * instance.scale;
    const drawH = drawW / Math.max(0.25, aspect);

    ctx.save();
    ctx.translate(instance.x * spec.width, instance.y * spec.height);
    ctx.rotate((instance.rotation * Math.PI) / 180);
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  // 5. Footer title & date stamp
  const footerTop = spec.height - spec.footerHeight;
  const centerX = spec.width / 2;
  const fontFamily = resolveCaptionFontFamily(editor.captionFont);
  const titleText = editor.title.trim();
  const dateText = editor.showDate ? editor.dateText.trim() : '';

  const baseTitleSize = Math.round(
    editor.layout === 'polaroid-1x1'
      ? 92
      : editor.layout === 'grid-2x2'
        ? 86
        : 64
  );
  const titleSize =
    editor.captionFont === 'handwritten'
      ? Math.round(baseTitleSize * 1.24)
      : editor.captionFont === 'mono'
        ? Math.round(baseTitleSize * 0.84)
        : baseTitleSize;
  const dateSize = Math.round(baseTitleSize * 0.48);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const maxCaptionWidth = spec.width - spec.padding * 2;
  if (titleText && dateText) {
    ctx.fillStyle = theme.textColor;
    ctx.font = `600 ${titleSize}px ${fontFamily}`;
    ctx.fillText(titleText, centerX, footerTop + spec.footerHeight * 0.42, maxCaptionWidth);

    ctx.fillStyle = theme.mutedTextColor;
    ctx.font = `500 ${dateSize}px ${resolveCaptionFontFamily('mono')}`;
    ctx.fillText(dateText, centerX, footerTop + spec.footerHeight * 0.72, maxCaptionWidth);
  } else if (titleText) {
    ctx.fillStyle = theme.textColor;
    ctx.font = `600 ${titleSize}px ${fontFamily}`;
    ctx.fillText(titleText, centerX, footerTop + spec.footerHeight * 0.52, maxCaptionWidth);
  } else if (dateText) {
    ctx.fillStyle = theme.mutedTextColor;
    ctx.font = `500 ${dateSize}px ${resolveCaptionFontFamily('mono')}`;
    ctx.fillText(dateText, centerX, footerTop + spec.footerHeight * 0.52, maxCaptionWidth);
  }
  ctx.restore();

  ctx.restore();
}

// ─── EXPORT HELPERS ───────────────────────────────────────────────────────────

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type = 'image/png',
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode canvas to Blob.'));
      },
      type,
      quality
    );
  });
}

function isDarkHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return false;
  return 0.299 * r + 0.587 * g + 0.114 * b < 110;
}

export async function exportStripPng(
  editor: EditorState,
  shots: CapturedShot[],
  selectedIndices?: number[]
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  await renderStripToCanvas(canvas, editor, shots, {
    scale: 1,
    selectedIndices,
  });
  return canvasToBlob(canvas, 'image/png');
}

export async function exportLockscreenPng(
  editor: EditorState,
  shots: CapturedShot[],
  selectedIndices?: number[]
): Promise<Blob> {
  const geom = getLockscreenGeometry(editor.layout);
  const theme = getFrameThemeById(editor.frameTheme);

  const stripCanvas = document.createElement('canvas');
  const spec = getLayoutSpec(editor.layout);
  const renderScale = Math.min(1, (geom.stripRect.w * 1.5) / spec.width);
  await renderStripToCanvas(stripCanvas, editor, shots, {
    scale: renderScale,
    selectedIndices,
  });

  const canvas = document.createElement('canvas');
  canvas.width = geom.width;
  canvas.height = geom.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  const darkBackdrop = isDarkHex(editor.customFrameColor || theme.bg);
  const grad = ctx.createLinearGradient(0, 0, geom.width, geom.height);
  if (darkBackdrop) {
    grad.addColorStop(0, '#1B1715');
    grad.addColorStop(0.55, '#141210');
    grad.addColorStop(1, '#261C18');
  } else {
    grad.addColorStop(0, '#FAF6F0');
    grad.addColorStop(0.55, '#F2E8DB');
    grad.addColorStop(1, '#E7D9C6');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, geom.width, geom.height);

  // Soft warm studio ambient glow behind the strip
  const glow = ctx.createRadialGradient(
    geom.width * 0.5,
    geom.stripRect.y + geom.stripRect.h * 0.4,
    80,
    geom.width * 0.5,
    geom.stripRect.y + geom.stripRect.h * 0.45,
    geom.width * 0.8
  );
  glow.addColorStop(
    0,
    darkBackdrop ? 'rgba(201, 154, 78, 0.22)' : 'rgba(232, 78, 60, 0.10)'
  );
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, geom.width, geom.height);

  // Drop-shadowed centered strip strictly below the 24% lockscreen clock safe-zone
  ctx.save();
  ctx.shadowColor = darkBackdrop
    ? 'rgba(0, 0, 0, 0.65)'
    : 'rgba(24, 21, 18, 0.24)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 22;
  ctx.drawImage(
    stripCanvas,
    geom.stripRect.x,
    geom.stripRect.y,
    geom.stripRect.w,
    geom.stripRect.h
  );
  ctx.restore();

  return canvasToBlob(canvas, 'image/png');
}

export async function exportPrintSheet4x6(
  editor: EditorState,
  shots: CapturedShot[],
  selectedIndices?: number[]
): Promise<Blob> {
  const geom = getPrintSheet4x6Geometry(editor.layout);
  const spec = getLayoutSpec(editor.layout);

  const stripCanvas = document.createElement('canvas');
  const renderScale = Math.min(1, (geom.strips[0].w * 1.5) / spec.width);
  await renderStripToCanvas(stripCanvas, editor, shots, {
    scale: renderScale,
    selectedIndices,
  });

  const canvas = document.createElement('canvas');
  canvas.width = geom.width;
  canvas.height = geom.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  // Crisp archival white 4x6 photo paper
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, geom.width, geom.height);

  for (const rect of geom.strips) {
    ctx.drawImage(stripCanvas, rect.x, rect.y, rect.w, rect.h);
    ctx.strokeStyle = 'rgba(24, 21, 18, 0.15)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
  }

  // Subtle dashed cut marks for clean dual-strip trimming
  ctx.save();
  ctx.strokeStyle = 'rgba(24, 21, 18, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 6]);
  for (const mark of geom.cutMarks) {
    ctx.beginPath();
    ctx.moveTo(mark.x1, mark.y1);
    ctx.lineTo(mark.x2, mark.y2);
    ctx.stroke();
  }
  ctx.restore();

  return canvasToBlob(canvas, 'image/png');
}

export function hasAnyLiveFrames(
  editor: EditorState,
  shots: CapturedShot[],
  selectedIndices?: number[]
): boolean {
  const active = getActiveShots(shots, selectedIndices ?? [], editor.layout);
  return active.some(
    (s) =>
      (Array.isArray(s.liveFrames) && s.liveFrames.length > 0) ||
      (Array.isArray(s.leftLiveFrames) && s.leftLiveFrames.length > 0) ||
      (Array.isArray(s.rightLiveFrames) && s.rightLiveFrames.length > 0)
  );
}

/**
 * Encodes an 8-frame looping animated Live Strip GIF at ~480px width using gifenc.
 * Returns null if none of the active shots contain pre-shutter liveFrames.
 */
export async function exportLiveStripGif(
  editor: EditorState,
  shots: CapturedShot[],
  selectedIndices?: number[]
): Promise<Blob | null> {
  if (!hasAnyLiveFrames(editor, shots, selectedIndices)) return null;

  const spec = getLayoutSpec(editor.layout);
  const targetWidth = 480;
  const scale = targetWidth / spec.width;
  const canvas = document.createElement('canvas');

  const gif = GIFEncoder();
  const frameCount = 8;

  for (let i = 0; i < frameCount; i++) {
    await renderStripToCanvas(canvas, editor, shots, {
      scale,
      liveFrameIndex: i,
      selectedIndices,
    });
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const { data, width, height } = ctx.getImageData(
      0,
      0,
      canvas.width,
      canvas.height
    );
    const palette = quantize(data, 256);
    const index = applyPalette(data, palette);
    gif.writeFrame(index, width, height, {
      palette,
      delay: 140,
      repeat: 0,
    });
  }

  gif.finish();
  const bytes = new Uint8Array(gif.bytes());
  return new Blob([bytes], { type: 'image/gif' });
}

/**
 * Records a smooth looping Live Strip WebM clip via canvas.captureStream(12) + MediaRecorder.
 * Returns null if MediaRecorder / captureStream is unsupported or no liveFrames exist.
 */
export async function exportLiveStripWebm(
  editor: EditorState,
  shots: CapturedShot[],
  selectedIndices?: number[]
): Promise<Blob | null> {
  if (
    typeof window === 'undefined' ||
    typeof MediaRecorder === 'undefined' ||
    !hasAnyLiveFrames(editor, shots, selectedIndices)
  ) {
    return null;
  }

  const spec = getLayoutSpec(editor.layout);
  const canvas = document.createElement('canvas');
  if (typeof canvas.captureStream !== 'function') return null;

  const mimeCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m));
  if (!mimeType) return null;

  const scale = 600 / spec.width;

  // Prime canvas dimensions before opening captureStream
  await renderStripToCanvas(canvas, editor, shots, {
    scale,
    liveFrameIndex: 0,
    selectedIndices,
  });

  const stream = canvas.captureStream(12);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 2_500_000,
  });

  const finished = new Promise<Blob | null>((resolve) => {
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onerror = () => resolve(null);
    recorder.onstop = () => {
      for (const track of stream.getTracks()) track.stop();
      resolve(chunks.length > 0 ? new Blob(chunks, { type: mimeType }) : null);
    };
  });

  recorder.start();

  // Render 2 full 8-frame loops (~2.0s total) for smooth playback in video players
  const totalFrames = 16;
  const frameDelayMs = 125;
  for (let i = 0; i < totalFrames; i++) {
    await renderStripToCanvas(canvas, editor, shots, {
      scale,
      liveFrameIndex: i % 8,
      selectedIndices,
    });
    await new Promise((r) => setTimeout(r, frameDelayMs));
  }

  if (recorder.state !== 'inactive') {
    recorder.stop();
  }

  return finished;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read Blob as data URL.'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error.'));
    reader.readAsDataURL(blob);
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
