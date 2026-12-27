import { describe, expect, it, vi } from 'vitest';
import {
  drawFrameBackground,
  FRAME_THEMES,
  getFrameThemeById,
} from '@/lib/presets';
import {
  exportLiveStripWebm,
  getActiveShots,
  getLayoutSpec,
  getLockscreenGeometry,
  getPrintSheet4x6Geometry,
  getShotSourcesForRender,
  hasAnyLiveFrames,
  renderStripToCanvas,
  resolveCaptionFontFamily,
  type SlotRect,
} from '@/lib/stripRenderer';
import {
  createDefaultEditorState,
  getRequiredShotCount,
  type CapturedShot,
  type FrameThemeId,
  type LayoutId,
} from '@/types/booth';

const ALL_LAYOUTS: LayoutId[] = [
  'strip-1x4',
  'grid-2x2',
  'strip-1x3',
  'polaroid-1x1',
  'newspaper-front',
  'magazine-cover',
];

function rectsOverlap(a: SlotRect, b: SlotRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function makeShot(index: number): CapturedShot {
  return {
    id: `shot-${index}`,
    index,
    dataUrl: `data:image/jpeg;base64,shot${index}`,
    createdAt: 1_700_000_000_000 + index * 1000,
  };
}

describe('getLayoutSpec', () => {
  it('returns exact canonical pixel dimensions for every layout', () => {
    expect(getLayoutSpec('strip-1x4')).toMatchObject({
      width: 1200,
      height: 3600,
    });
    expect(getLayoutSpec('grid-2x2')).toMatchObject({
      width: 2400,
      height: 2400,
    });
    expect(getLayoutSpec('strip-1x3')).toMatchObject({
      width: 1200,
      height: 2800,
    });
    expect(getLayoutSpec('polaroid-1x1')).toMatchObject({
      width: 1600,
      height: 2000,
    });
    expect(getLayoutSpec('newspaper-front')).toMatchObject({
      width: 1600,
      height: 2400,
      padding: 88,
      gap: 44,
      footerHeight: 330,
    });
    expect(getLayoutSpec('magazine-cover')).toMatchObject({
      width: 1600,
      height: 2200,
      padding: 0,
      gap: 0,
      footerHeight: 0,
    });
  });

  it('lays out editorial press slots with exact broadsheet and full-bleed geometry', () => {
    const news = getLayoutSpec('newspaper-front');
    expect(news.slots).toEqual([
      { x: 88, y: 468, w: 1424, h: 900 },
      { x: 88, y: 1412, w: 690, h: 560 },
      { x: 822, y: 1412, w: 690, h: 560 },
    ]);

    const mag = getLayoutSpec('magazine-cover');
    expect(mag.slots).toEqual([{ x: 0, y: 0, w: 1600, h: 2200 }]);
  });

  it('produces exact slot counts matching getRequiredShotCount with valid non-overlapping bounds', () => {
    for (const layout of ALL_LAYOUTS) {
      const spec = getLayoutSpec(layout);
      expect(spec.slots).toHaveLength(getRequiredShotCount(layout));

      for (const slot of spec.slots) {
        expect(slot.w).toBeGreaterThan(0);
        expect(slot.h).toBeGreaterThan(0);
        expect(slot.x).toBeGreaterThanOrEqual(spec.padding);
        expect(slot.y).toBeGreaterThanOrEqual(spec.padding);
        expect(slot.x + slot.w).toBeLessThanOrEqual(spec.width - spec.padding);
        expect(slot.y + slot.h).toBeLessThanOrEqual(
          spec.height - spec.footerHeight
        );
      }

      for (let i = 0; i < spec.slots.length; i++) {
        for (let j = i + 1; j < spec.slots.length; j++) {
          expect(rectsOverlap(spec.slots[i], spec.slots[j])).toBe(false);
        }
      }
    }
  });
});

describe('getActiveShots', () => {
  const sixShots = Array.from({ length: 6 }, (_, i) => makeShot(i));

  it('respects selectedIndices order and caps to layout slot count', () => {
    const picked = getActiveShots(sixShots, [5, 2, 0, 4, 1], 'strip-1x4');
    expect(picked.map((s) => s.index)).toEqual([5, 2, 0, 4]);

    const picked3 = getActiveShots(sixShots, [4, 1, 3, 0], 'strip-1x3');
    expect(picked3.map((s) => s.index)).toEqual([4, 1, 3]);

    const picked1 = getActiveShots(sixShots, [3, 2], 'polaroid-1x1');
    expect(picked1.map((s) => s.index)).toEqual([3]);

    const pickedNews = getActiveShots(sixShots, [5, 1, 3, 2], 'newspaper-front');
    expect(pickedNews.map((s) => s.index)).toEqual([5, 1, 3]);

    const pickedMag = getActiveShots(sixShots, [4, 0], 'magazine-cover');
    expect(pickedMag.map((s) => s.index)).toEqual([4]);
  });

  it('deduplicates repeated indices and falls back cleanly when selectedIndices is empty', () => {
    const deduped = getActiveShots(sixShots, [2, 2, 4, 4], 'strip-1x4');
    expect(deduped.map((s) => s.index)).toEqual([2, 4]);

    const fallback = getActiveShots(sixShots, [], 'grid-2x2');
    expect(fallback.map((s) => s.index)).toEqual([0, 1, 2, 3]);
  });

  it('returns empty array when no shots exist', () => {
    expect(getActiveShots([], [0, 1], 'strip-1x4')).toEqual([]);
  });
});

describe('getLockscreenGeometry', () => {
  it('fits every layout inside 1170x2532 strictly below the top 24% clock safe-zone', () => {
    for (const layout of ALL_LAYOUTS) {
      const spec = getLayoutSpec(layout);
      const geom = getLockscreenGeometry(layout);

      expect(geom.width).toBe(1170);
      expect(geom.height).toBe(2532);
      expect(geom.safeTopHeight).toBeGreaterThanOrEqual(Math.floor(2532 * 0.24));

      const r = geom.stripRect;
      expect(r.x).toBeGreaterThan(0);
      expect(r.x + r.w).toBeLessThan(geom.width);
      expect(r.y).toBeGreaterThanOrEqual(geom.safeTopHeight);
      expect(r.y + r.h).toBeLessThan(geom.height);

      // Preserves original strip aspect ratio within 1%
      const expectedAspect = spec.width / spec.height;
      const actualAspect = r.w / r.h;
      expect(Math.abs(actualAspect - expectedAspect)).toBeLessThan(0.01);
    }
  });
});

describe('getPrintSheet4x6Geometry', () => {
  it('places two identical non-overlapping strips side by side on a 1200x1800 300-DPI sheet', () => {
    for (const layout of ALL_LAYOUTS) {
      const spec = getLayoutSpec(layout);
      const geom = getPrintSheet4x6Geometry(layout);

      expect(geom.width).toBe(1200);
      expect(geom.height).toBe(1800);

      const [left, right] = geom.strips;
      expect(left.w).toBe(right.w);
      expect(left.h).toBe(right.h);
      expect(left.y).toBe(right.y);
      expect(rectsOverlap(left, right)).toBe(false);

      // Left strip stays on left half, right strip on right half
      expect(left.x).toBeGreaterThan(0);
      expect(left.x + left.w).toBeLessThan(geom.width / 2);
      expect(right.x).toBeGreaterThan(geom.width / 2);
      expect(right.x + right.w).toBeLessThan(geom.width);
      expect(left.y).toBeGreaterThan(0);
      expect(left.y + left.h).toBeLessThan(geom.height);

      // Aspect ratio preserved
      const expectedAspect = spec.width / spec.height;
      expect(Math.abs(left.w / left.h - expectedAspect)).toBeLessThan(0.01);

      // Includes cut marks within sheet bounds
      expect(geom.cutMarks.length).toBeGreaterThanOrEqual(4);
      for (const m of geom.cutMarks) {
        expect(m.x1).toBeGreaterThanOrEqual(0);
        expect(m.x2).toBeLessThanOrEqual(geom.width);
        expect(m.y1).toBeGreaterThanOrEqual(0);
        expect(m.y2).toBeLessThanOrEqual(geom.height);
      }
    }
  });
});

describe('Duo liveFrames rendering & detection', () => {
  it('animates Duo left and right halves independently without bleeding right onto left', () => {
    const duoBoth: CapturedShot = {
      id: 'duo-1',
      index: 0,
      dataUrl: 'L-static',
      leftDataUrl: 'L-static',
      rightDataUrl: 'R-static',
      leftLiveFrames: ['L-0', 'L-1'],
      rightLiveFrames: ['R-0', 'R-1'],
      liveFrames: ['L-0', 'L-1'],
      createdAt: 1,
    };

    expect(getShotSourcesForRender(duoBoth, 1)).toEqual({
      isDuo: true,
      primaryUrl: 'L-1',
      rightUrl: 'R-1',
    });

    // When only right has liveFrames, left must stay on leftDataUrl
    const duoRightOnly: CapturedShot = {
      id: 'duo-2',
      index: 0,
      dataUrl: 'L-static',
      leftDataUrl: 'L-static',
      rightDataUrl: 'R-static',
      rightLiveFrames: ['R-0', 'R-1'],
      liveFrames: ['R-0', 'R-1'],
      createdAt: 1,
    };

    expect(getShotSourcesForRender(duoRightOnly, 1)).toEqual({
      isDuo: true,
      primaryUrl: 'L-static',
      rightUrl: 'R-1',
    });

    const editor = createDefaultEditorState({ layout: 'polaroid-1x1' });
    expect(
      hasAnyLiveFrames(editor, [
        {
          id: 'duo-3',
          index: 0,
          dataUrl: 'L',
          leftDataUrl: 'L',
          rightDataUrl: 'R',
          rightLiveFrames: ['R-0'],
          createdAt: 1,
        },
      ])
    ).toBe(true);
  });
});

describe('Designer frame packs', () => {
  it('registers thermal-receipt, cherry-blossom, and pressed-botanical themes with procedural painters', () => {
    const newPacks: Array<{ id: FrameThemeId; pattern: string }> = [
      { id: 'thermal-receipt', pattern: 'receipt' },
      { id: 'cherry-blossom', pattern: 'blossom' },
      { id: 'pressed-botanical', pattern: 'botanical' },
    ];

    expect(FRAME_THEMES).toHaveLength(11);

    const makeMockGrad = () => ({ addColorStop: vi.fn() });
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      bezierCurveTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      arc: vi.fn(),
      arcTo: vi.fn(),
      ellipse: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      setLineDash: vi.fn(),
      fillText: vi.fn(),
      createLinearGradient: vi.fn(makeMockGrad),
      createRadialGradient: vi.fn(makeMockGrad),
    } as unknown as CanvasRenderingContext2D;

    for (const pack of newPacks) {
      const theme = getFrameThemeById(pack.id);
      expect(theme.id).toBe(pack.id);
      expect(theme.pattern).toBe(pack.pattern);
      expect(() =>
        drawFrameBackground(mockCtx, 1200, 3600, theme)
      ).not.toThrow();
    }
  });
});

describe('Editorial press renderStripToCanvas', () => {
  function createMockCanvas() {
    const fillTextCalls: string[] = [];
    const makeMockGrad = () => ({ addColorStop: vi.fn() });
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      setTransform: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      bezierCurveTo: vi.fn(),
      arc: vi.fn(),
      arcTo: vi.fn(),
      ellipse: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      setLineDash: vi.fn(),
      drawImage: vi.fn(),
      createPattern: vi.fn(() => null),
      createLinearGradient: vi.fn(makeMockGrad),
      createRadialGradient: vi.fn(makeMockGrad),
      measureText: vi.fn((text: string) => ({ width: text.length * 16 })),
      fillText: vi.fn((text: string) => {
        fillTextCalls.push(text);
      }),
    } as unknown as CanvasRenderingContext2D;

    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctx),
    } as unknown as HTMLCanvasElement;

    return { canvas, ctx, fillTextCalls };
  }

  it('renders newspaper-front masthead, headline, dateline, and subline without duplicate standard footer', async () => {
    const { canvas, fillTextCalls } = createMockCanvas();
    const editor = createDefaultEditorState({
      layout: 'newspaper-front',
      title: 'KOMA STUDIO',
      dateText: '2026.12.26',
      pressMasthead: 'THE SEOUL DAILY',
      pressHeadline: 'NIGHT IN HONGDAE',
      pressDateline: 'SEOUL <-> NYC',
      pressSubline: 'SPECIAL LATE EDITION',
      doodles: [
        {
          id: 'd1',
          color: '#E84E3C',
          size: 8,
          mode: 'ink',
          points: [
            { x: 0.2, y: 0.2 },
            { x: 0.5, y: 0.5 },
          ],
        },
      ],
    });

    await renderStripToCanvas(canvas, editor, [makeShot(0), makeShot(1), makeShot(2)]);

    expect(canvas.width).toBe(1600);
    expect(canvas.height).toBe(2400);
    const joined = fillTextCalls.join(' ');
    expect(joined).toContain('SEOUL <-> NYC');
    expect(joined).toContain('NIGHT IN HONGDAE');
    expect(joined).toContain('SPECIAL LATE EDITION');
    expect(joined).toContain('2026.12.26');
    // Standard footer title ('KOMA STUDIO') must not be rendered as a separate footer
    expect(fillTextCalls).not.toContain('KOMA STUDIO');
  });

  it('renders magazine-cover masthead, coverlines, and barcode without standard footer', async () => {
    const { canvas, fillTextCalls } = createMockCanvas();
    const editor = createDefaultEditorState({
      layout: 'magazine-cover',
      title: 'KOMA STUDIO',
      dateText: '2026.12.26',
      pressMasthead: 'KOMA',
      pressHeadline: 'THE DUO ISSUE',
      pressDateline: 'ISSUE NO. 07',
      pressSubline: 'EXCLUSIVE STUDIO PORTRAIT',
    });

    await renderStripToCanvas(canvas, editor, [makeShot(0)]);

    expect(canvas.width).toBe(1600);
    expect(canvas.height).toBe(2200);
    const joined = fillTextCalls.join(' ');
    expect(joined).toContain('ISSUE NO. 07');
    expect(joined).toContain('THE DUO ISSUE');
    expect(joined).toContain('EXCLUSIVE STUDIO PORTRAIT');
    expect(joined).toContain('9 772026 042108');
    expect(fillTextCalls).not.toContain('KOMA STUDIO');
  });

  it('uses default editorial headlines when title is default KOMA STUDIO and adapts ink color for dark/light customFrameColor', async () => {
    const newsMock = createMockCanvas();
    const fillStylesOnText: string[] = [];
    newsMock.ctx.fillText = vi.fn((text: string) => {
      newsMock.fillTextCalls.push(text);
      fillStylesOnText.push(String(newsMock.ctx.fillStyle));
    });

    await renderStripToCanvas(
      newsMock.canvas,
      createDefaultEditorState({
        layout: 'newspaper-front',
        frameTheme: 'ivory-classic',
        customFrameColor: '#141210',
      }),
      [makeShot(0), makeShot(1), makeShot(2)]
    );

    expect(newsMock.fillTextCalls.join(' ')).toContain(
      'CAUGHT IN THE SAME FRAME'
    );
    expect(newsMock.fillTextCalls).not.toContain('KOMA STUDIO');
    // Dark custom tint must switch ink to light (#FAF6F0) rather than keeping #181512
    expect(fillStylesOnText).toContain('#FAF6F0');
    expect(fillStylesOnText).not.toContain('#181512');

    const magMock = createMockCanvas();
    await renderStripToCanvas(
      magMock.canvas,
      createDefaultEditorState({ layout: 'magazine-cover' }),
      [makeShot(0)]
    );
    expect(magMock.fillTextCalls.join(' ')).toContain('THE DUO ISSUE');
    expect(magMock.fillTextCalls).not.toContain('KOMA STUDIO');
  });
});

describe('resolveCaptionFontFamily', () => {
  it('returns editorial Georgia serif without stale Fraunces variable and valid stacks for handwritten and mono', () => {
    const serif = resolveCaptionFontFamily('serif');
    expect(serif).toBe('Georgia, "Times New Roman", serif');
    expect(serif).not.toContain('fraunces');

    expect(resolveCaptionFontFamily('handwritten')).toContain('cursive');
    expect(resolveCaptionFontFamily('mono')).toContain('monospace');
  });

  it('awaits document.fonts.load for handwritten captions, skips it for serif, and survives rejected loads', async () => {
    const loadMock = vi.fn().mockResolvedValue([]);
    vi.stubGlobal('document', { fonts: { load: loadMock } });

    const makeCanvas = () => {
      const fillText = vi.fn();
      const ctx = {
        save: vi.fn(),
        restore: vi.fn(),
        setTransform: vi.fn(),
        fillRect: vi.fn(),
        strokeRect: vi.fn(),
        beginPath: vi.fn(),
        closePath: vi.fn(),
        rect: vi.fn(),
        clip: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        quadraticCurveTo: vi.fn(),
        bezierCurveTo: vi.fn(),
        arc: vi.fn(),
        arcTo: vi.fn(),
        ellipse: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        translate: vi.fn(),
        rotate: vi.fn(),
        setLineDash: vi.fn(),
        drawImage: vi.fn(),
        createPattern: vi.fn(() => null),
        createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
        createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
        measureText: vi.fn(() => ({ width: 40 })),
        fillText,
      } as unknown as CanvasRenderingContext2D;
      return {
        canvas: {
          width: 0,
          height: 0,
          getContext: vi.fn(() => ctx),
        } as unknown as HTMLCanvasElement,
        fillText,
      };
    };

    try {
      const hand = makeCanvas();
      await renderStripToCanvas(
        hand.canvas,
        createDefaultEditorState({
          layout: 'polaroid-1x1',
          captionFont: 'handwritten',
          title: 'Tokyo Nights',
        }),
        [makeShot(0)]
      );
      expect(loadMock).toHaveBeenCalledTimes(1);
      expect(loadMock.mock.calls[0][0]).toContain('cursive');
      expect(loadMock.mock.calls[0][1]).toBe('Tokyo Nights');

      loadMock.mockClear();
      const serif = makeCanvas();
      await renderStripToCanvas(
        serif.canvas,
        createDefaultEditorState({
          layout: 'polaroid-1x1',
          captionFont: 'serif',
          title: 'Classic Print',
        }),
        [makeShot(0)]
      );
      expect(loadMock).not.toHaveBeenCalled();

      loadMock.mockRejectedValueOnce(new Error('network offline'));
      const offline = makeCanvas();
      await renderStripToCanvas(
        offline.canvas,
        createDefaultEditorState({
          layout: 'polaroid-1x1',
          captionFont: 'handwritten',
          title: 'Offline Strip',
        }),
        [makeShot(0)]
      );
      expect(offline.fillText).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('exportLiveStripWebm stream cleanup', () => {
  it('stops captureStream tracks and recorder when MediaRecorder errors or rendering throws mid-loop', async () => {
    const stopTrack = vi.fn();
    let renderCount = 0;
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      setTransform: vi.fn(),
      fillRect: vi.fn(() => {
        renderCount += 1;
        // Throw on second render pass inside the recording loop
        if (renderCount > 10) {
          throw new Error('simulated canvas failure');
        }
      }),
      strokeRect: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      bezierCurveTo: vi.fn(),
      arc: vi.fn(),
      arcTo: vi.fn(),
      ellipse: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      setLineDash: vi.fn(),
      drawImage: vi.fn(),
      createPattern: vi.fn(() => null),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      measureText: vi.fn(() => ({ width: 40 })),
      fillText: vi.fn(),
    } as unknown as CanvasRenderingContext2D;

    let stopCalls = 0;
    let triggerRecorderError = false;
    class MockMediaRecorder {
      static isTypeSupported = () => true;
      state: 'inactive' | 'recording' = 'inactive';
      ondataavailable: ((ev: { data: Blob }) => void) | null = null;
      onerror: (() => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = 'recording';
        if (triggerRecorderError) {
          this.state = 'inactive';
          this.onerror?.();
        }
      }
      stop() {
        stopCalls += 1;
        this.state = 'inactive';
        this.onstop?.();
      }
    }

    class MockImage {
      naturalWidth = 640;
      naturalHeight = 480;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        this.onload?.();
      }
    }

    vi.stubGlobal('window', {});
    vi.stubGlobal('Image', MockImage);
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
    vi.stubGlobal('MediaRecorder', MockMediaRecorder);
    vi.stubGlobal('document', {
      documentElement: {},
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => mockCtx,
        captureStream: () => ({ getTracks: () => [{ stop: stopTrack }] }),
      }),
    });

    const liveShot: CapturedShot = {
      ...makeShot(0),
      liveFrames: ['data:image/jpeg;base64,f0', 'data:image/jpeg;base64,f1'],
    };

    try {
      // 1. Mid-loop render exception stops recorder and stream tracks via finally
      await expect(
        exportLiveStripWebm(
          createDefaultEditorState({ layout: 'polaroid-1x1' }),
          [liveShot]
        )
      ).rejects.toThrow('simulated canvas failure');
      expect(stopCalls).toBe(1);
      expect(stopTrack).toHaveBeenCalledTimes(1);

      // 2. MediaRecorder onerror stops stream tracks and resolves null
      renderCount = -1000;
      triggerRecorderError = true;
      stopTrack.mockClear();
      const errBlob = await exportLiveStripWebm(
        createDefaultEditorState({ layout: 'polaroid-1x1' }),
        [liveShot]
      );
      expect(errBlob).toBeNull();
      expect(stopTrack).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
