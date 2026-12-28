import { computeCoverCrop } from '@/lib/camera';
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

    case 'newspaper-front': {
      const width = 1600;
      const height = 2400;
      const padding = 88;
      const gap = 44;
      const footerHeight = 330;
      return {
        width,
        height,
        padding,
        gap,
        footerHeight,
        slots: [
          { x: 88, y: 468, w: 1424, h: 900 },
          { x: 88, y: 1412, w: 690, h: 560 },
          { x: 822, y: 1412, w: 690, h: 560 },
        ],
      };
    }

    case 'magazine-cover': {
      const width = 1600;
      const height = 2200;
      return {
        width,
        height,
        padding: 0,
        gap: 0,
        footerHeight: 0,
        slots: [{ x: 0, y: 0, w: 1600, h: 2200 }],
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
  const crop = computeCoverCrop(srcW, srcH, dw, dh);
  if (!crop) return;

  ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, dx, dy, dw, dh);
}

export function resolveCaptionFontFamily(captionFont: CaptionFontId): string {
  const readVar = (varName: string): string | null => {
    if (typeof window === 'undefined') return null;
    const raw = getComputedStyle(document.documentElement)
      .getPropertyValue(varName)
      .trim();
    return raw.length > 0 ? raw : null;
  };

  switch (captionFont) {
    case 'serif':
      return 'Georgia, "Times New Roman", serif';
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

async function ensureCaptionFontReady(
  captionFont: CaptionFontId,
  sampleText: string
): Promise<void> {
  if (captionFont === 'serif') return;
  if (
    typeof document === 'undefined' ||
    !('fonts' in document) ||
    typeof document.fonts?.load !== 'function'
  ) {
    return;
  }

  const family = resolveCaptionFontFamily(captionFont);
  const text = sampleText.trim() || 'Koma Studio 2026';
  let timerId: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      document.fonts.load(`600 48px ${family}`, text).catch(() => undefined),
      new Promise<void>((resolve) => {
        timerId = setTimeout(resolve, 1500);
      }),
    ]);
  } finally {
    if (timerId !== undefined) clearTimeout(timerId);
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

function drawDoubleRule(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color: string,
  thickFirst = true
): void {
  const y1 = y;
  const y2 = y + 9;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = thickFirst ? 5 : 1.5;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y1);
  ctx.stroke();

  ctx.lineWidth = thickFirst ? 1.5 : 5;
  ctx.beginPath();
  ctx.moveTo(x1, y2);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function drawTrackedCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  maxWidth: number,
  tracking: number
): void {
  if (!text) return;
  const chars = Array.from(text);
  if (tracking <= 0 || chars.length <= 1) {
    ctx.textAlign = 'center';
    ctx.fillText(text, cx, cy, maxWidth);
    return;
  }

  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const rawTotal =
    widths.reduce((sum, w) => sum + w, 0) + tracking * (chars.length - 1);

  if (rawTotal > maxWidth) {
    // Fall back to standard fitted centered text without overflow
    ctx.textAlign = 'center';
    ctx.fillText(text, cx, cy, maxWidth);
    return;
  }

  ctx.save();
  ctx.textAlign = 'left';
  let cursorX = cx - rawTotal / 2;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursorX, cy);
    cursorX += widths[i] + tracking;
  }
  ctx.restore();
}

function wrapEditorialLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  if (maxLines <= 1) return [words.join(' ')];

  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (lines.length < maxLines - 1) {
      lines.push(current);
      current = words[i];
    } else {
      current = candidate;
    }
  }
  lines.push(current);
  return lines;
}

function drawNewspaperPressChrome(
  ctx: CanvasRenderingContext2D,
  spec: LayoutSpec,
  editor: EditorState,
  theme: ReturnType<typeof getFrameThemeById>
): void {
  const serifFamily = resolveCaptionFontFamily('serif');
  const monoFamily = resolveCaptionFontFamily('mono');
  const leftX = spec.padding;
  const rightX = spec.width - spec.padding;
  const innerW = rightX - leftX;
  const centerX = spec.width / 2;

  const ink = theme.textColor;
  const mutedInk = theme.mutedTextColor;
  const paperBg = editor.customFrameColor || theme.bg;

  ctx.save();

  // Solid archival backing plates keep broadsheet typography legible over patterned frame packs without clipping 35mm sprocket rails
  if (theme.pattern !== 'solid') {
    const plateX = leftX - 8;
    const plateW = innerW + 16;
    ctx.fillStyle = paperBg;
    ctx.fillRect(plateX, 56, plateW, 396);
    ctx.fillRect(plateX, 2002, plateW, 314);
    ctx.strokeStyle = theme.borderColor;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    ctx.strokeRect(plateX, 56, plateW, 396);
    ctx.strokeRect(plateX, 2002, plateW, 314);
    ctx.globalAlpha = 1;
  }

  // Top thick+thin double rule framing the masthead band
  drawDoubleRule(ctx, leftX, rightX, 84, ink, true);

  // Dateline rail
  const dateline = (editor.pressDateline?.trim() || 'SPECIAL EDITION').toUpperCase();
  const dateLabel =
    editor.showDate && editor.dateText.trim()
      ? editor.dateText.trim()
      : 'ARCHIVE EDITION';

  ctx.fillStyle = mutedInk;
  ctx.font = `600 24px ${monoFamily}`;
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillText(dateline, leftX, 122, innerW * 0.44);

  ctx.textAlign = 'center';
  ctx.fillText('VOL. I · NO. 01', centerX, 122, innerW * 0.24);

  ctx.textAlign = 'right';
  ctx.fillText(dateLabel, rightX, 122, innerW * 0.3);

  // Thin rule below dateline rail
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(leftX, 148);
  ctx.lineTo(rightX, 148);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Towering serif masthead
  const masthead = (editor.pressMasthead?.trim() || 'THE KOMA TIMES').toUpperCase();
  ctx.fillStyle = ink;
  ctx.font = `700 108px ${serifFamily}`;
  ctx.textBaseline = 'middle';
  drawTrackedCenteredText(ctx, masthead, centerX, 224, innerW, 5);

  // Thin+thick double rule below masthead
  drawDoubleRule(ctx, leftX, rightX, 294, ink, false);

  // Bold front-page headline (ignore unmodified default title so press copy shows by default)
  const customTitle = editor.title.trim();
  const titleFallback =
    customTitle && customTitle !== 'KOMA STUDIO' ? customTitle : '';
  const headline = (
    editor.pressHeadline?.trim() ||
    titleFallback ||
    'CAUGHT IN THE SAME FRAME'
  ).toUpperCase();
  ctx.fillStyle = ink;
  let headlineSize = 66;
  ctx.font = `700 ${headlineSize}px ${serifFamily}`;
  if (ctx.measureText(headline).width > innerW) {
    headlineSize = 54;
    ctx.font = `700 ${headlineSize}px ${serifFamily}`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(headline, centerX, 378, innerW);

  // Hairline editorial rule above lead photo
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(leftX, 444);
  ctx.lineTo(rightX, 444);
  ctx.stroke();

  // Horizontal rule between hero lead photo (Slot 0) and column photos (Slots 1 & 2)
  ctx.beginPath();
  ctx.moveTo(leftX, 1390);
  ctx.lineTo(rightX, 1390);
  ctx.stroke();

  // Hairline vertical column divider between Slot 1 & Slot 2
  const colDividerX = spec.width / 2;
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(colDividerX, 1412);
  ctx.lineTo(colDividerX, 1972);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Pull-quote / colophon footer below slots 1-2
  drawDoubleRule(ctx, leftX, rightX, 2020, ink, false);

  const subline =
    editor.pressSubline?.trim() || 'ARCHIVAL 300 DPI · KOMA AUTOMAT PRESS';
  ctx.fillStyle = ink;
  ctx.font = `italic 500 38px ${serifFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(subline, centerX, 2116, innerW - 40);

  // Colophon micro rail
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(leftX, 2192);
  ctx.lineTo(rightX, 2192);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.fillStyle = mutedInk;
  ctx.font = `500 21px ${monoFamily}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('PRINTED AT KOMA STUDIO', leftX, 2236, innerW * 0.42);
  ctx.textAlign = 'center';
  ctx.fillText('◆', centerX, 2236);
  ctx.textAlign = 'right';
  ctx.fillText('300 DPI ARCHIVAL EDITION', rightX, 2236, innerW * 0.42);

  // Bottom double editorial rule
  drawDoubleRule(ctx, leftX, rightX, 2298, ink, false);

  ctx.restore();
}

function drawMagazineCoverChrome(
  ctx: CanvasRenderingContext2D,
  spec: LayoutSpec,
  editor: EditorState
): void {
  const serifFamily = resolveCaptionFontFamily('serif');
  const monoFamily = resolveCaptionFontFamily('mono');
  const marginX = 88;
  const innerW = spec.width - marginX * 2;
  const centerX = spec.width / 2;

  ctx.save();

  // Subtle dark editorial top & bottom contrast scrim gradients for guaranteed legibility
  const topScrim = ctx.createLinearGradient(0, 0, 0, 560);
  topScrim.addColorStop(0, 'rgba(12, 10, 9, 0.58)');
  topScrim.addColorStop(0.55, 'rgba(12, 10, 9, 0.22)');
  topScrim.addColorStop(1, 'rgba(12, 10, 9, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, spec.width, 560);

  const bottomScrim = ctx.createLinearGradient(0, 1380, 0, spec.height);
  bottomScrim.addColorStop(0, 'rgba(12, 10, 9, 0)');
  bottomScrim.addColorStop(0.46, 'rgba(12, 10, 9, 0.34)');
  bottomScrim.addColorStop(1, 'rgba(12, 10, 9, 0.78)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, 1380, spec.width, spec.height - 1380);

  // Issue & date rail across very top
  const dateline = (editor.pressDateline?.trim() || 'ISSUE NO. 01').toUpperCase();
  const dateLabel =
    editor.showDate && editor.dateText.trim()
      ? editor.dateText.trim()
      : 'COLLECTOR EDITION';

  ctx.fillStyle = 'rgba(250, 247, 240, 0.9)';
  ctx.font = `600 24px ${monoFamily}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(dateline, marginX, 64, innerW * 0.56);

  ctx.textAlign = 'right';
  ctx.fillText(dateLabel, spec.width - marginX, 64, innerW * 0.4);

  // Crisp top hairline beneath issue rail
  ctx.strokeStyle = 'rgba(250, 247, 240, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(marginX, 92);
  ctx.lineTo(spec.width - marginX, 92);
  ctx.stroke();

  // Towering high-fashion serif masthead across top (y ≈ 185)
  const masthead = (editor.pressMasthead?.trim() || 'KOMA').toUpperCase();
  ctx.save();
  ctx.fillStyle = '#FAF7F0';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 5;
  const mastheadFontSize = masthead.length <= 6 ? 196 : masthead.length <= 12 ? 148 : 112;
  const mastheadTracking = masthead.length <= 6 ? 34 : masthead.length <= 12 ? 12 : 4;
  ctx.font = `700 ${mastheadFontSize}px ${serifFamily}`;
  ctx.textBaseline = 'middle';
  drawTrackedCenteredText(ctx, masthead, centerX, 185, innerW, mastheadTracking);
  ctx.restore();

  // Lower-left third editorial headline & subline stack (clear of lower-right barcode box)
  const barcodeW = 276;
  const barcodeH = 196;
  const barcodeX = spec.width - marginX - barcodeW; // 1236
  const barcodeY = spec.height - marginX - barcodeH; // 1916
  const coverTextMaxW = barcodeX - marginX - 64; // 1084

  const customTitle = editor.title.trim();
  const titleFallback =
    customTitle && customTitle !== 'KOMA STUDIO' ? customTitle : '';
  const headline = (
    editor.pressHeadline?.trim() ||
    titleFallback ||
    'THE DUO ISSUE'
  ).toUpperCase();
  const subline = (
    editor.pressSubline?.trim() || 'EXCLUSIVE STUDIO PORTRAIT'
  ).toUpperCase();

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 3;

  // Editorial champagne-gold kicker rule
  ctx.fillStyle = '#E2BA72';
  ctx.fillRect(marginX, 1742, 72, 5);

  let headlineFontSize = 84;
  ctx.font = `700 ${headlineFontSize}px ${serifFamily}`;
  let lines = wrapEditorialLines(ctx, headline, coverTextMaxW, 2);
  if (lines.some((line) => ctx.measureText(line).width > coverTextMaxW)) {
    headlineFontSize = 68;
    ctx.font = `700 ${headlineFontSize}px ${serifFamily}`;
    lines = wrapEditorialLines(ctx, headline, coverTextMaxW, 2);
  }

  ctx.fillStyle = '#FAF7F0';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const lineHeight = Math.round(headlineFontSize * 1.08);
  const headlineStartY = lines.length === 1 ? 1820 : 1776;
  lines.forEach((line, idx) => {
    ctx.fillText(line, marginX, headlineStartY + idx * lineHeight, coverTextMaxW);
  });

  // Cover subline & micro colophon
  const sublineY = headlineStartY + lines.length * lineHeight + 24;
  ctx.fillStyle = 'rgba(250, 246, 238, 0.9)';
  ctx.font = `600 26px ${monoFamily}`;
  ctx.fillText(subline, marginX, sublineY, coverTextMaxW);

  ctx.fillStyle = 'rgba(250, 246, 238, 0.65)';
  ctx.font = `500 20px ${monoFamily}`;
  ctx.fillText('KOMA AUTOMAT  ·  ARCHIVAL 300 DPI', marginX, 2088, coverTextMaxW);
  ctx.restore();

  // Crisp white-backed monochrome EAN magazine barcode box in lower-right corner
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#FAF8F4';
  ctx.fillRect(barcodeX, barcodeY, barcodeW, barcodeH);
  ctx.restore();

  ctx.strokeStyle = 'rgba(24, 21, 18, 0.18)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(barcodeX, barcodeY, barcodeW, barcodeH);

  // Barcode header rail
  ctx.fillStyle = '#181512';
  ctx.font = `700 16px ${monoFamily}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText('KOMA PRESS', barcodeX + 18, barcodeY + 14);
  ctx.textAlign = 'right';
  ctx.fillText('01', barcodeX + barcodeW - 18, barcodeY + 14);

  // EAN-13 style monochrome vertical bars with taller left/center/right guard bars
  const eanWeights = [
    1, 1, 1, // left guard (0..2)
    2, 1, 2, 2, 1, 1, 3, 1, 2, 1, 1, 2, 2, 1, 1, 3, 1, 1, 2, 1, // left digits
    1, 1, 1, 1, 1, // center guard (23..27)
    1, 2, 1, 2, 2, 1, 1, 3, 1, 2, 1, 1, 2, 2, 1, 1, 2, 1, 3, 1, // right digits
    1, 1, 1, // right guard (48..50)
  ];
  const barAreaX = barcodeX + 18;
  const barAreaY = barcodeY + 42;
  const barAreaW = barcodeW - 36;
  const barNormalH = 104;
  const barGuardH = 116;
  const totalUnits = eanWeights.reduce((acc, w) => acc + w, 0);
  const unitW = barAreaW / totalUnits;

  let bx = barAreaX;
  ctx.fillStyle = '#181512';
  for (let i = 0; i < eanWeights.length; i++) {
    const w = eanWeights[i] * unitW;
    const isGuard = i <= 2 || (i >= 23 && i <= 27) || i >= 48;
    if (i % 2 === 0) {
      ctx.fillRect(bx, barAreaY, Math.max(1, w), isGuard ? barGuardH : barNormalH);
    }
    bx += w;
  }

  // EAN digits along bottom of card
  ctx.fillStyle = '#181512';
  ctx.font = `600 17px ${monoFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('9 772026 042108', barcodeX + barcodeW / 2, barcodeY + barcodeH - 12);

  ctx.restore();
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
      editor.stickers.map(async (st) => {
        if (st.customSrc) {
          return {
            instance: st,
            def: undefined,
            img: await loadImage(st.customSrc),
          };
        }
        return {
          instance: st,
          def: getStickerById(st.stickerId),
          img: await loadStickerImage(st.stickerId),
        };
      })
    ),
    ensureCaptionFontReady(editor.captionFont, editor.title),
  ]);

  if (opts.shouldCancel?.()) return;

  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  // 1. Frame theme background (warm newsprint for newspaper default, contrasting ink for custom frame tints)
  const baseTheme =
    editor.layout === 'newspaper-front' &&
    editor.frameTheme === 'ivory-classic' &&
    !editor.customFrameColor
      ? { ...theme, bg: '#F3EFE6', borderColor: '#D6CFC1' }
      : theme;

  const effectiveTheme = editor.customFrameColor
    ? isDarkHex(editor.customFrameColor)
      ? { ...baseTheme, textColor: '#FAF6F0', mutedTextColor: '#B8AEA2' }
      : { ...baseTheme, textColor: '#181512', mutedTextColor: '#756A60' }
    : baseTheme;

  drawFrameBackground(
    ctx,
    spec.width,
    spec.height,
    effectiveTheme,
    editor.customFrameColor
  );

  if (
    editor.layout === 'newspaper-front' &&
    editor.frameTheme === 'ivory-classic' &&
    !editor.customFrameColor
  ) {
    // Subtle deterministic newsprint fiber texture
    let seed = 6203;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    ctx.save();
    ctx.fillStyle = 'rgba(92, 82, 68, 0.055)';
    for (let i = 0; i < 360; i++) {
      const fx = rand() * spec.width;
      const fy = rand() * spec.height;
      const fw = 1 + rand() * 2.2;
      ctx.fillRect(fx, fy, fw, fw * 0.7);
    }
    ctx.restore();
  }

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

    // Subtle crisp frame inset border (skip on full-bleed magazine cover)
    if (editor.layout !== 'magazine-cover') {
      ctx.save();
      ctx.strokeStyle =
        editor.layout === 'newspaper-front'
          ? 'rgba(24, 21, 18, 0.26)'
          : 'rgba(24, 21, 18, 0.14)';
      ctx.lineWidth = Math.max(2, spec.width * 0.002);
      ctx.strokeRect(slot.x, slot.y, slot.w, slot.h);
      ctx.restore();
    }
  });

  // 3. Editorial Press layouts render typography, rules & cover chrome beneath doodles/stickers
  if (editor.layout === 'newspaper-front') {
    drawNewspaperPressChrome(ctx, spec, editor, effectiveTheme);
  } else if (editor.layout === 'magazine-cover') {
    drawMagazineCoverChrome(ctx, spec, editor);
  }

  // 4. Freehand doodles (normalized 0..1) — always above press chrome
  for (const stroke of editor.doodles) {
    drawDoodleStroke(ctx, stroke, spec.width, spec.height);
  }

  // 5. Vector & custom uploaded stickers (normalized x/y, scale, rotation in degrees) — always above press chrome
  const baseUnit = Math.min(spec.width, spec.height);
  for (const { instance, def, img } of loadedStickers) {
    if (!img) continue;
    const aspect = instance.customSrc
      ? (instance.customAspect ?? img.naturalWidth / Math.max(1, img.naturalHeight))
      : (def?.aspect ?? img.naturalWidth / Math.max(1, img.naturalHeight));
    const drawW = baseUnit * 0.22 * instance.scale;
    const drawH = drawW / Math.max(0.25, aspect);

    ctx.save();
    ctx.translate(instance.x * spec.width, instance.y * spec.height);
    ctx.rotate((instance.rotation * Math.PI) / 180);
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  // 6. Standard centered footer title & date stamp (skipped for editorial press layouts)
  if (
    editor.layout !== 'newspaper-front' &&
    editor.layout !== 'magazine-cover'
  ) {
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
      ctx.fillStyle = effectiveTheme.textColor;
      ctx.font = `600 ${titleSize}px ${fontFamily}`;
      ctx.fillText(titleText, centerX, footerTop + spec.footerHeight * 0.42, maxCaptionWidth);

      ctx.fillStyle = effectiveTheme.mutedTextColor;
      ctx.font = `500 ${dateSize}px ${resolveCaptionFontFamily('mono')}`;
      ctx.fillText(dateText, centerX, footerTop + spec.footerHeight * 0.72, maxCaptionWidth);
    } else if (titleText) {
      ctx.fillStyle = effectiveTheme.textColor;
      ctx.font = `600 ${titleSize}px ${fontFamily}`;
      ctx.fillText(titleText, centerX, footerTop + spec.footerHeight * 0.52, maxCaptionWidth);
    } else if (dateText) {
      ctx.fillStyle = effectiveTheme.mutedTextColor;
      ctx.font = `500 ${dateSize}px ${resolveCaptionFontFamily('mono')}`;
      ctx.fillText(dateText, centerX, footerTop + spec.footerHeight * 0.52, maxCaptionWidth);
    }
    ctx.restore();
  }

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

  const { GIFEncoder, applyPalette, quantize } = await import('gifenc');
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
  const stopTracks = () => {
    for (const track of stream.getTracks()) track.stop();
  };
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 2_500_000,
  });

  const finished = new Promise<Blob | null>((resolve) => {
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onerror = () => {
      stopTracks();
      resolve(null);
    };
    recorder.onstop = () => {
      stopTracks();
      resolve(chunks.length > 0 ? new Blob(chunks, { type: mimeType }) : null);
    };
  });

  recorder.start();

  // Render 2 full 8-frame loops (~2.0s total) for smooth playback in video players
  const totalFrames = 16;
  const frameDelayMs = 125;
  try {
    for (let i = 0; i < totalFrames; i++) {
      await renderStripToCanvas(canvas, editor, shots, {
        scale,
        liveFrameIndex: i % 8,
        selectedIndices,
      });
      await new Promise((r) => setTimeout(r, frameDelayMs));
    }
  } finally {
    if (recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      stopTracks();
    }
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
