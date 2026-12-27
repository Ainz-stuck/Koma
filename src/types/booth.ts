export type BoothStyleId = 'classic' | 'velvet' | 'k-trend' | 'meme' | 'upload';

export type LayoutId =
  | 'strip-1x4'
  | 'grid-2x2'
  | 'strip-1x3'
  | 'polaroid-1x1'
  | 'newspaper-front'
  | 'magazine-cover';

export type FilterId =
  | 'original'
  | 'warm-film'
  | 'seoul-soft'
  | 'noir-1930'
  | 'vintage-sepia'
  | 'flash-35mm'
  | 'dreamy-pastel'
  | 'night-neon';

export type FrameThemeId =
  | 'ivory-classic'
  | 'midnight-noir'
  | 'cherry-check'
  | 'film-35mm'
  | 'pastel-clouds'
  | 'velvet-gold'
  | 'y2k-chrome'
  | 'polaroid-paper'
  | 'thermal-receipt'
  | 'cherry-blossom'
  | 'pressed-botanical';

export type FacePropId =
  | 'none'
  | 'heart-shades'
  | 'vintage-tortoise'
  | 'satin-bow'
  | 'cat-ears'
  | 'rosy-freckles'
  | 'sparkle-halo'
  | 'pixel-shades';

export type PoseGuideId =
  | 'none'
  | 'half-heart'
  | 'pinky-promise'
  | 'cheers'
  | 'back-to-back';

export type SplitSceneId =
  | 'none'
  | 'velvet-curtain'
  | 'paris-cafe'
  | 'seoul-laundromat'
  | 'karaoke-neon'
  | 'tokyo-subway'
  | 'sunny-picnic';

export type CaptureMode = '6-pick-4' | 'direct';

export type RoomPhase = 'lobby' | 'shooting' | 'selecting' | 'editing';

export type CaptionFontId = 'serif' | 'handwritten' | 'mono';

export interface CapturedShot {
  id: string;
  index: number;
  dataUrl: string;
  leftDataUrl?: string;
  rightDataUrl?: string;
  liveFrames?: string[];
  leftLiveFrames?: string[];
  rightLiveFrames?: string[];
  prompt?: string;
  createdAt: number;
}

export interface StickerInstance {
  id: string;
  stickerId: string;
  /** Normalized horizontal center in 0..1 relative to strip canvas */
  x: number;
  /** Normalized vertical center in 0..1 relative to strip canvas */
  y: number;
  scale: number;
  /** Rotation in degrees */
  rotation: number;
  /** Optional raster data URL for custom uploaded stickers */
  customSrc?: string;
  /** Optional width/height aspect ratio (0.25..4) for custom stickers */
  customAspect?: number;
}

export interface DoodleStroke {
  id: string;
  color: string;
  size: number;
  mode: 'ink' | 'neon';
  /** Normalized points in 0..1 relative to strip canvas */
  points: Array<{ x: number; y: number }>;
}

export interface EditorState {
  layout: LayoutId;
  filter: FilterId;
  grain: boolean;
  frameTheme: FrameThemeId;
  customFrameColor?: string;
  stickers: StickerInstance[];
  doodles: DoodleStroke[];
  title: string;
  showDate: boolean;
  dateText: string;
  captionFont: CaptionFontId;
  pressMasthead?: string;
  pressHeadline?: string;
  pressDateline?: string;
  pressSubline?: string;
}

export type EditorPatch =
  | { type: 'set-layout'; layout: LayoutId }
  | { type: 'set-filter'; filter: FilterId }
  | { type: 'set-grain'; grain: boolean }
  | { type: 'set-frame'; frameTheme: FrameThemeId; customFrameColor?: string }
  | {
      type: 'set-caption';
      title?: string;
      showDate?: boolean;
      dateText?: string;
      captionFont?: CaptionFontId;
      pressMasthead?: string;
      pressHeadline?: string;
      pressDateline?: string;
      pressSubline?: string;
    }
  | { type: 'sticker-add'; sticker: StickerInstance }
  | {
      type: 'sticker-update';
      id: string;
      changes: Partial<Omit<StickerInstance, 'id'>>;
    }
  | { type: 'sticker-remove'; id: string }
  | { type: 'doodle-add'; stroke: DoodleStroke }
  | { type: 'doodle-remove'; id: string }
  | { type: 'doodle-clear' }
  | { type: 'replace-state'; state: EditorState };

export interface Participant {
  id: string;
  name: string;
  city?: string;
  mirrored?: boolean;
  seat: 0 | 1;
  ready: boolean;
  connected: boolean;
}

export interface BoothSettings {
  style: BoothStyleId;
  layout: LayoutId;
  captureMode: CaptureMode;
  countdownSec: 3 | 5;
  posePrompts: boolean;
  splitScene: SplitSceneId;
  useAiBg: boolean;
  poseGuide: PoseGuideId;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: number;
}

export interface ReactionEvent {
  id: string;
  emoji: string;
  senderId: string;
  /** Normalized horizontal spawn coordinate in 0..1 */
  x: number;
  createdAt: number;
}

export interface PartnerCursor {
  senderId: string;
  name: string;
  city?: string;
  seat: 0 | 1;
  /** Normalized cursor coordinate in 0..1 */
  x: number;
  y: number;
  active: boolean;
}

export interface CountdownPlan {
  code?: string;
  totalShots: number;
  countdownSec: 3 | 5;
  shotTimestamps: number[];
  prompts: string[];
  startedAt?: number;
}

export interface RoomState {
  code: string;
  phase: RoomPhase;
  participants: Participant[];
  settings: BoothSettings;
  shots: CapturedShot[];
  selectedIndices: number[];
  editor: EditorState;
  createdAt: number;
  updatedAt: number;
}

export interface SavedStripRecord {
  id: string;
  createdAt: number;
  mode: 'solo' | 'duo' | 'upload';
  boothStyle: BoothStyleId;
  shots: CapturedShot[];
  selectedIndices: number[];
  editor: EditorState;
  thumbnailDataUrl: string;
  hasLiveClips: boolean;
}

const clamp = (value: number, min: number, max: number): number => {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
};

export function formatStripDate(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}.${mm}.${dd}`;
}

export function getRequiredShotCount(layout: LayoutId): number {
  switch (layout) {
    case 'strip-1x4':
    case 'grid-2x2':
      return 4;
    case 'strip-1x3':
    case 'newspaper-front':
      return 3;
    case 'polaroid-1x1':
    case 'magazine-cover':
      return 1;
  }
}

export function createDefaultEditorState(
  overrides: Partial<EditorState> = {}
): EditorState {
  return {
    layout: 'strip-1x4',
    filter: 'original',
    grain: false,
    frameTheme: 'ivory-classic',
    stickers: [],
    doodles: [],
    title: 'KOMA STUDIO',
    showDate: true,
    dateText: formatStripDate(),
    captionFont: 'serif',
    ...overrides,
  };
}

export function createDefaultBoothSettings(
  overrides: Partial<BoothSettings> = {}
): BoothSettings {
  return {
    style: 'classic',
    layout: 'strip-1x4',
    captureMode: '6-pick-4',
    countdownSec: 3,
    posePrompts: true,
    splitScene: 'none',
    useAiBg: false,
    poseGuide: 'none',
    ...overrides,
  };
}

export const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
export const CUSTOM_STICKER_SRC_RE = /^data:image\/(?:png|webp|jpeg);base64,/i;
export const MAX_CUSTOM_STICKER_SRC_LEN = 160_000;
export const MAX_CUSTOM_STICKERS = 20;
export const MAX_STICKERS = 100;
export const MAX_DOODLES = 200;

function sanitizeSticker(sticker: StickerInstance): StickerInstance {
  const out: StickerInstance = {
    id: sticker.id,
    stickerId: sticker.stickerId,
    x: clamp(sticker.x, 0, 1),
    y: clamp(sticker.y, 0, 1),
    scale: clamp(sticker.scale, 0.2, 4),
    rotation: Number.isFinite(sticker.rotation) ? sticker.rotation : 0,
  };
  if (
    typeof sticker.customSrc === 'string' &&
    sticker.customSrc.length <= MAX_CUSTOM_STICKER_SRC_LEN &&
    CUSTOM_STICKER_SRC_RE.test(sticker.customSrc)
  ) {
    out.customSrc = sticker.customSrc;
  }
  if (
    typeof sticker.customAspect === 'number' &&
    Number.isFinite(sticker.customAspect)
  ) {
    out.customAspect = clamp(sticker.customAspect, 0.25, 4);
  }
  return out;
}

function sanitizeStroke(stroke: DoodleStroke): DoodleStroke {
  return {
    ...stroke,
    color: HEX_COLOR_RE.test(stroke.color) ? stroke.color : '#161311',
    size: clamp(stroke.size, 1, 48),
    points: stroke.points.map((p) => ({
      x: clamp(p.x, 0, 1),
      y: clamp(p.y, 0, 1),
    })),
  };
}

/**
 * Pure deterministic reducer shared by server RoomManager and client StripEditor.
 */
export function applyEditorPatch(
  state: EditorState,
  patch: EditorPatch
): EditorState {
  switch (patch.type) {
    case 'set-layout':
      return { ...state, layout: patch.layout };

    case 'set-filter':
      return { ...state, filter: patch.filter };

    case 'set-grain':
      return { ...state, grain: patch.grain };

    case 'set-frame':
      return {
        ...state,
        frameTheme: patch.frameTheme,
        customFrameColor:
          typeof patch.customFrameColor === 'string' &&
          HEX_COLOR_RE.test(patch.customFrameColor)
            ? patch.customFrameColor
            : undefined,
      };

    case 'set-caption':
      return {
        ...state,
        title: patch.title !== undefined ? patch.title.slice(0, 60) : state.title,
        showDate: patch.showDate !== undefined ? patch.showDate : state.showDate,
        dateText:
          patch.dateText !== undefined
            ? patch.dateText.slice(0, 32)
            : state.dateText,
        captionFont:
          patch.captionFont !== undefined ? patch.captionFont : state.captionFont,
        pressMasthead:
          patch.pressMasthead !== undefined
            ? patch.pressMasthead.slice(0, 48)
            : state.pressMasthead,
        pressHeadline:
          patch.pressHeadline !== undefined
            ? patch.pressHeadline.slice(0, 80)
            : state.pressHeadline,
        pressDateline:
          patch.pressDateline !== undefined
            ? patch.pressDateline.slice(0, 64)
            : state.pressDateline,
        pressSubline:
          patch.pressSubline !== undefined
            ? patch.pressSubline.slice(0, 96)
            : state.pressSubline,
      };

    case 'sticker-add': {
      const next = sanitizeSticker(patch.sticker);
      const exists = state.stickers.some((s) => s.id === next.id);
      return {
        ...state,
        stickers: exists
          ? state.stickers.map((s) => (s.id === next.id ? next : s))
          : [...state.stickers, next],
      };
    }

    case 'sticker-update':
      return {
        ...state,
        stickers: state.stickers.map((s) =>
          s.id === patch.id ? sanitizeSticker({ ...s, ...patch.changes }) : s
        ),
      };

    case 'sticker-remove':
      return {
        ...state,
        stickers: state.stickers.filter((s) => s.id !== patch.id),
      };

    case 'doodle-add': {
      if (patch.stroke.points.length === 0) return state;
      const next = sanitizeStroke(patch.stroke);
      const exists = state.doodles.some((d) => d.id === next.id);
      return {
        ...state,
        doodles: exists
          ? state.doodles.map((d) => (d.id === next.id ? next : d))
          : [...state.doodles, next],
      };
    }

    case 'doodle-remove':
      return {
        ...state,
        doodles: state.doodles.filter((d) => d.id !== patch.id),
      };

    case 'doodle-clear':
      return { ...state, doodles: [] };

    case 'replace-state':
      return {
        ...patch.state,
        title: patch.state.title.slice(0, 60),
        dateText: patch.state.dateText.slice(0, 32),
        captionFont:
          patch.state.captionFont === 'handwritten' ||
          patch.state.captionFont === 'mono'
            ? patch.state.captionFont
            : 'serif',
        customFrameColor:
          typeof patch.state.customFrameColor === 'string' &&
          HEX_COLOR_RE.test(patch.state.customFrameColor)
            ? patch.state.customFrameColor
            : undefined,
        pressMasthead:
          typeof patch.state.pressMasthead === 'string'
            ? patch.state.pressMasthead.slice(0, 48)
            : undefined,
        pressHeadline:
          typeof patch.state.pressHeadline === 'string'
            ? patch.state.pressHeadline.slice(0, 80)
            : undefined,
        pressDateline:
          typeof patch.state.pressDateline === 'string'
            ? patch.state.pressDateline.slice(0, 64)
            : undefined,
        pressSubline:
          typeof patch.state.pressSubline === 'string'
            ? patch.state.pressSubline.slice(0, 96)
            : undefined,
        stickers: patch.state.stickers.map(sanitizeSticker),
        doodles: patch.state.doodles.map(sanitizeStroke),
      };
  }
}
