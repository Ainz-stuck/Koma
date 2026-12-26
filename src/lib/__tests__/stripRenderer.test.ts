import { describe, expect, it } from 'vitest';
import {
  getActiveShots,
  getLayoutSpec,
  getLockscreenGeometry,
  getPrintSheet4x6Geometry,
  getShotSourcesForRender,
  hasAnyLiveFrames,
  type SlotRect,
} from '@/lib/stripRenderer';
import {
  createDefaultEditorState,
  getRequiredShotCount,
  type CapturedShot,
  type LayoutId,
} from '@/types/booth';

const ALL_LAYOUTS: LayoutId[] = [
  'strip-1x4',
  'grid-2x2',
  'strip-1x3',
  'polaroid-1x1',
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
