import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FACE_PROPS,
  POSE_GUIDES,
  drawFaceProp,
  getPoseGuideMarkup,
  mapFaceLandmarkPoint,
  type FaceLandmarkPoint,
} from '@/lib/faceProps';
import {
  MAX_CUSTOM_STICKER_CHARS,
  MAX_CUSTOM_STICKER_FILE_BYTES,
  prepareCustomSticker,
} from '@/lib/customSticker';

function createMockCtx() {
  const grad = { addColorStop: vi.fn() };
  return {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    arc: vi.fn(),
    arcTo: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    clip: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    createLinearGradient: vi.fn(() => grad),
    createRadialGradient: vi.fn(() => grad),
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetY: 0,
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
}

function makeCanonicalFace(): FaceLandmarkPoint[] {
  const pts: FaceLandmarkPoint[] = Array.from({ length: 300 }, () => ({
    x: 0.5,
    y: 0.5,
  }));
  pts[33] = { x: 0.36, y: 0.44 }; // viewer-left eye in unmirrored frame
  pts[263] = { x: 0.64, y: 0.46 }; // viewer-right eye in unmirrored frame
  pts[168] = { x: 0.5, y: 0.45 }; // nose bridge
  pts[10] = { x: 0.5, y: 0.24 }; // forehead crown
  pts[50] = { x: 0.34, y: 0.58 }; // left cheek
  pts[280] = { x: 0.66, y: 0.58 }; // right cheek
  pts[152] = { x: 0.5, y: 0.78 }; // chin
  return pts;
}

describe('faceProps geometry & painters', () => {
  it('maps normalized face landmarks accurately through cover-crop and horizontal mirror', () => {
    // 16:9 webcam (1280x720) cover-cropped into 3:4 Duo pane (480x640):
    // sw = 720 * (3/4) = 540, sx = (1280 - 540) / 2 = 370
    const center = mapFaceLandmarkPoint(
      { x: 0.5, y: 0.5 },
      { width: 480, height: 640, srcWidth: 1280, srcHeight: 720, mirror: false }
    );
    expect(center).toEqual({ x: 240, y: 320 });

    // Point at left edge of cover-crop window (px = 370 -> x = 370/1280) maps to 0 unmirrored, 480 mirrored
    const leftCrop = mapFaceLandmarkPoint(
      { x: 370 / 1280, y: 0.25 },
      { width: 480, height: 640, srcWidth: 1280, srcHeight: 720, mirror: false }
    );
    expect(leftCrop?.x).toBeCloseTo(0, 4);
    expect(leftCrop?.y).toBeCloseTo(160, 4);

    const mirroredLeft = mapFaceLandmarkPoint(
      { x: 370 / 1280, y: 0.25 },
      { width: 480, height: 640, srcWidth: 1280, srcHeight: 720, mirror: true }
    );
    expect(mirroredLeft?.x).toBeCloseTo(480, 4);
    expect(mirroredLeft?.y).toBeCloseTo(160, 4);

    // Invalid dimensions return null safely
    expect(
      mapFaceLandmarkPoint(
        { x: 0.5, y: 0.5 },
        { width: 0, height: 640, srcWidth: 1280, srcHeight: 720, mirror: false }
      )
    ).toBeNull();
  });

  it('draws all 7 AR face props cleanly in both mirrored and unmirrored modes and skips short/empty landmarks', () => {
    const face = makeCanonicalFace();
    const opts = {
      width: 600,
      height: 800,
      srcWidth: 1280,
      srcHeight: 960,
      mirror: true,
    };

    for (const prop of FACE_PROPS) {
      const ctx = createMockCtx();
      expect(() => drawFaceProp(ctx, prop.id, [face], opts)).not.toThrow();
      expect(() =>
        drawFaceProp(ctx, prop.id, [face], { ...opts, mirror: false })
      ).not.toThrow();
      if (prop.id === 'none') {
        expect(ctx.save).not.toHaveBeenCalled();
      } else {
        expect(ctx.save).toHaveBeenCalled();
      }
    }

    // Degenerate landmarks (< 281 points) safely no-op
    const ctx = createMockCtx();
    drawFaceProp(ctx, 'heart-shades', [[{ x: 0.5, y: 0.5 }]], opts);
    expect(ctx.save).not.toHaveBeenCalled();
  });

  it('returns valid SVG path/circle markup for every pose guide and null for none', () => {
    expect(getPoseGuideMarkup('none')).toBeNull();
    for (const guide of POSE_GUIDES) {
      if (guide.id === 'none') continue;
      const markup = getPoseGuideMarkup(guide.id);
      expect(markup).not.toBeNull();
      expect(markup?.viewBox).toBe('0 0 100 100');
      expect(markup?.paths.length).toBeGreaterThan(0);
    }
  });
});

describe('prepareCustomSticker', () => {
  const originalDocument = globalThis.document;
  const originalImage = globalThis.Image;

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'document', {
      value: originalDocument,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'Image', {
      value: originalImage,
      configurable: true,
    });
  });

  function stubBrowserCanvas(opts: {
    naturalWidth: number;
    naturalHeight: number;
    webpPayloadLen?: number;
  }) {
    const ctx = createMockCtx();
    const createdCanvases: Array<{ width: number; height: number }> = [];
    const createObjectURL = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:koma-sticker-test');
    const revokeObjectURL = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {});

    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        createElement: (tag: string) => {
          if (tag !== 'canvas') return {};
          const canvas = {
            width: 0,
            height: 0,
            getContext: () => ctx,
            toDataURL: (mime: string, quality?: number) => {
              if (mime === 'image/webp') {
                // Simulate shrinking payload as quality or canvas width drops
                const base = opts.webpPayloadLen ?? 4000;
                const scaled = Math.round(
                  base * (quality ?? 0.85) * (canvas.width / 256)
                );
                return `data:image/webp;base64,${'A'.repeat(Math.max(8, scaled))}`;
              }
              return `data:image/png;base64,${'B'.repeat(200)}`;
            },
          };
          createdCanvases.push(canvas);
          return canvas;
        },
      },
    });

    class MockImage {
      naturalWidth = opts.naturalWidth;
      naturalHeight = opts.naturalHeight;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        this.onload?.();
      }
    }

    Object.defineProperty(globalThis, 'Image', {
      value: MockImage,
      configurable: true,
    });

    return { createdCanvases, createObjectURL, revokeObjectURL };
  }

  it('rejects non-image and oversized (>20 MB) files cleanly and revokes object URLs', async () => {
    const { createObjectURL, revokeObjectURL } = stubBrowserCanvas({
      naturalWidth: 100,
      naturalHeight: 100,
    });
    const textFile = { type: 'text/plain', size: 128 } as File;
    await expect(prepareCustomSticker(textFile, 'original')).rejects.toThrow(
      /image file/i
    );

    const hugeFile = {
      type: 'image/png',
      size: MAX_CUSTOM_STICKER_FILE_BYTES + 1,
    } as File;
    await expect(prepareCustomSticker(hugeFile, 'original')).rejects.toThrow(
      /20 MB/i
    );
    expect(createObjectURL).not.toHaveBeenCalled();

    await prepareCustomSticker({ type: 'image/png', size: 1024 } as File, 'original');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:koma-sticker-test');
  });

  it('clamps extreme tiny aspect ratios (5x1 and 1x5) inside server [0.25, 4] bounds', async () => {
    stubBrowserCanvas({ naturalWidth: 5, naturalHeight: 1 });
    const wide = await prepareCustomSticker(
      { type: 'image/png' } as File,
      'original'
    );
    expect(wide.aspect).toBeLessThanOrEqual(4);
    expect(wide.aspect).toBeGreaterThanOrEqual(0.25);

    stubBrowserCanvas({ naturalWidth: 1, naturalHeight: 5 });
    const tall = await prepareCustomSticker(
      { type: 'image/png' } as File,
      'original'
    );
    expect(tall.aspect).toBeGreaterThanOrEqual(0.25);
    expect(tall.aspect).toBeLessThanOrEqual(4);
  });

  it('shapes circle and polaroid stickers and steps down resolution to stay under byte budget', async () => {
    stubBrowserCanvas({ naturalWidth: 800, naturalHeight: 600 });
    const circle = await prepareCustomSticker(
      { type: 'image/jpeg' } as File,
      'circle'
    );
    expect(circle.aspect).toBe(1);
    expect(circle.dataUrl.startsWith('data:image/webp;base64,')).toBe(true);

    const polaroid = await prepareCustomSticker(
      { type: 'image/jpeg' } as File,
      'polaroid'
    );
    expect(polaroid.aspect).toBeCloseTo(220 / 256, 3);

    // Oversized initial payload triggers scale-down pass and still succeeds under MAX_CUSTOM_STICKER_CHARS
    const { createdCanvases } = stubBrowserCanvas({
      naturalWidth: 1200,
      naturalHeight: 1200,
      webpPayloadLen: 260_000,
    });
    const shrunk = await prepareCustomSticker(
      { type: 'image/png' } as File,
      'original'
    );
    expect(shrunk.dataUrl.length).toBeLessThanOrEqual(MAX_CUSTOM_STICKER_CHARS);
    expect(createdCanvases.length).toBeGreaterThan(1);
  });
});
