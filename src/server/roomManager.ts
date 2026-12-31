import { customAlphabet, nanoid } from 'nanoid';
import { DUO_POSE_PROMPTS } from '@/lib/presets';
import { buildAutoDateline, buildAutoStripTitle } from '@/lib/profile';
import {
  CUSTOM_STICKER_SRC_RE,
  HEX_COLOR_RE,
  MAX_CUSTOM_STICKERS,
  MAX_CUSTOM_STICKER_SRC_LEN,
  MAX_DOODLES,
  MAX_STICKERS,
  applyEditorPatch,
  createDefaultBoothSettings,
  createDefaultEditorState,
  getRequiredShotCount,
  type BoothSettings,
  type BoothStyleId,
  type CaptureMode,
  type CapturedShot,
  type CountdownPlan,
  type EditorPatch,
  type FilterId,
  type FrameThemeId,
  type LayoutId,
  type Participant,
  type PoseGuideId,
  type RoomPhase,
  type RoomState,
  type SplitSceneId,
} from '@/types/booth';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;

const generateRoomCode = customAlphabet(ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH);
const ROOM_CODE_RE = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

const VALID_STYLES = new Set<BoothStyleId>([
  'classic',
  'velvet',
  'k-trend',
  'meme',
  'upload',
]);
const VALID_LAYOUTS = new Set<LayoutId>([
  'strip-1x4',
  'grid-2x2',
  'strip-1x3',
  'polaroid-1x1',
  'newspaper-front',
  'magazine-cover',
]);
const VALID_CAPTURE_MODES = new Set<CaptureMode>(['6-pick-4', 'direct']);
const VALID_PHASES = new Set<RoomPhase>([
  'lobby',
  'shooting',
  'selecting',
  'editing',
]);
const VALID_SCENES = new Set<SplitSceneId>([
  'none',
  'velvet-curtain',
  'paris-cafe',
  'seoul-laundromat',
  'karaoke-neon',
  'tokyo-subway',
  'sunny-picnic',
]);
const VALID_FILTERS = new Set<FilterId>([
  'original',
  'warm-film',
  'seoul-soft',
  'noir-1930',
  'vintage-sepia',
  'flash-35mm',
  'dreamy-pastel',
  'night-neon',
]);
const VALID_FRAMES = new Set<FrameThemeId>([
  'ivory-classic',
  'midnight-noir',
  'cherry-check',
  'film-35mm',
  'pastel-clouds',
  'velvet-gold',
  'y2k-chrome',
  'polaroid-paper',
  'thermal-receipt',
  'cherry-blossom',
  'pressed-botanical',
]);
const VALID_POSE_GUIDES = new Set<PoseGuideId>([
  'none',
  'half-heart',
  'pinky-promise',
  'cheers',
  'back-to-back',
]);

export const DEFAULT_MAX_ROOMS = 500;
export const DEFAULT_MAX_TOTAL_SHOT_BYTES = 200 * 1024 * 1024;
export const DEFAULT_DISCONNECTED_GRACE_MS = 15 * 60 * 1000;

export interface RecoverableRoomSnapshot {
  code: string;
  participants: Array<
    Pick<Participant, 'id' | 'name' | 'city' | 'mirrored' | 'seat'>
  >;
  settings: BoothSettings;
  editor: RoomState['editor'];
  createdAt: number;
  updatedAt: number;
}

export class RoomCapacityError extends Error {
  constructor() {
    super('Maximum active rooms reached');
    this.name = 'RoomCapacityError';
  }
}

export { DUO_POSE_PROMPTS };

export type CountdownStartPayload = CountdownPlan & {
  code: string;
  startedAt: number;
};

export type JoinRoomResult =
  | {
      ok: true;
      room: RoomState;
      participant: Participant;
      rejoined: boolean;
    }
  | {
      ok: false;
      error: 'INVALID_CODE' | 'NOT_FOUND' | 'ROOM_FULL';
    };

export interface ReadyResult {
  room: RoomState;
  countdown?: CountdownStartPayload;
}

export interface SubmitFrameInput {
  code: string;
  participantId: string;
  shotIndex: number;
  dataUrl: string;
  liveFrames?: string[];
}

export interface SubmitFrameResult {
  room: RoomState;
  shot: CapturedShot | null;
  allShotsComplete: boolean;
}

interface PendingSideFrame {
  dataUrl: string;
  liveFrames?: string[];
}

interface PendingShotSlot {
  left?: PendingSideFrame;
  right?: PendingSideFrame;
}

interface ActiveSession {
  totalShots: number;
  countdownSec: 3 | 5;
  shotTimestamps: number[];
  prompts: string[];
  startedAt: number;
  pendingFrames: Map<number, PendingShotSlot>;
}

interface InternalRoom {
  state: RoomState;
  session: ActiveSession | null;
}

export interface RoomManagerOptions {
  now?: () => number;
  random?: () => number;
  maxRooms?: number;
  maxTotalShotBytes?: number;
}

function estimateSideFrameBytes(frame?: PendingSideFrame): number {
  if (!frame) return 0;
  let bytes = frame.dataUrl.length;
  if (frame.liveFrames) {
    for (const f of frame.liveFrames) bytes += f.length;
  }
  return bytes;
}

function estimateShotBytes(shot: CapturedShot): number {
  let bytes =
    shot.dataUrl.length +
    (shot.leftDataUrl?.length ?? 0) +
    (shot.rightDataUrl?.length ?? 0);
  for (const list of [shot.liveFrames, shot.leftLiveFrames, shot.rightLiveFrames]) {
    if (list) {
      for (const f of list) bytes += f.length;
    }
  }
  return bytes;
}

function estimateRoomShotBytes(entry: InternalRoom): number {
  let total = 0;
  for (const shot of entry.state.shots) {
    total += estimateShotBytes(shot);
  }
  if (entry.session) {
    for (const slot of entry.session.pendingFrames.values()) {
      total += estimateSideFrameBytes(slot.left);
      total += estimateSideFrameBytes(slot.right);
    }
  }
  return total;
}

export function normalizeRoomCode(code: string): string {
  return code.trim().toUpperCase();
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_RE.test(normalizeRoomCode(code));
}

export function sanitizeParticipantName(
  name: string | undefined,
  fallback: string
): string {
  if (typeof name !== 'string') return fallback;
  const cleaned = name.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 32);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function sanitizeCity(city: unknown): string | undefined {
  if (typeof city !== 'string') return undefined;
  const cleaned = city.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 32);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function sanitizeBoothSettingsPatch(
  patch: unknown
): Partial<BoothSettings> {
  if (!patch || typeof patch !== 'object') return {};
  const raw = patch as Record<string, unknown>;
  const out: Partial<BoothSettings> = {};

  if (typeof raw.style === 'string' && VALID_STYLES.has(raw.style as BoothStyleId)) {
    out.style = raw.style as BoothStyleId;
  }
  if (typeof raw.layout === 'string' && VALID_LAYOUTS.has(raw.layout as LayoutId)) {
    out.layout = raw.layout as LayoutId;
  }
  if (
    typeof raw.captureMode === 'string' &&
    VALID_CAPTURE_MODES.has(raw.captureMode as CaptureMode)
  ) {
    out.captureMode = raw.captureMode as CaptureMode;
  }
  if (raw.countdownSec === 3 || raw.countdownSec === 5) {
    out.countdownSec = raw.countdownSec;
  }
  if (typeof raw.posePrompts === 'boolean') {
    out.posePrompts = raw.posePrompts;
  }
  if (
    typeof raw.splitScene === 'string' &&
    VALID_SCENES.has(raw.splitScene as SplitSceneId)
  ) {
    out.splitScene = raw.splitScene as SplitSceneId;
  }
  if (typeof raw.useAiBg === 'boolean') {
    out.useAiBg = raw.useAiBg;
  }
  if (
    typeof raw.poseGuide === 'string' &&
    VALID_POSE_GUIDES.has(raw.poseGuide as PoseGuideId)
  ) {
    out.poseGuide = raw.poseGuide as PoseGuideId;
  }
  return out;
}

export function isValidRoomPhase(phase: unknown): phase is RoomPhase {
  return typeof phase === 'string' && VALID_PHASES.has(phase as RoomPhase);
}

function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isValidCaptionFont(value: unknown): boolean {
  return value === 'serif' || value === 'handwritten' || value === 'mono';
}

function isValidCustomSrc(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    value.length <= MAX_CUSTOM_STICKER_SRC_LEN &&
    CUSTOM_STICKER_SRC_RE.test(value)
  );
}

function isValidCustomAspect(value: unknown): boolean {
  return isFiniteNum(value) && value >= 0.25 && value <= 4;
}

function isValidSticker(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const s = value as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    s.id.length > 0 &&
    s.id.length <= 64 &&
    typeof s.stickerId === 'string' &&
    s.stickerId.length > 0 &&
    s.stickerId.length <= 64 &&
    isFiniteNum(s.x) &&
    isFiniteNum(s.y) &&
    isFiniteNum(s.scale) &&
    isFiniteNum(s.rotation) &&
    (s.customSrc === undefined || isValidCustomSrc(s.customSrc)) &&
    (s.customAspect === undefined || isValidCustomAspect(s.customAspect))
  );
}

function isValidDoodleStroke(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const stroke = value as Record<string, unknown>;
  return (
    typeof stroke.id === 'string' &&
    stroke.id.length > 0 &&
    stroke.id.length <= 64 &&
    typeof stroke.color === 'string' &&
    HEX_COLOR_RE.test(stroke.color) &&
    isFiniteNum(stroke.size) &&
    (stroke.mode === 'ink' || stroke.mode === 'neon') &&
    Array.isArray(stroke.points) &&
    stroke.points.length <= 2000 &&
    stroke.points.every(
      (pt) =>
        Boolean(pt) &&
        typeof pt === 'object' &&
        isFiniteNum((pt as { x: unknown }).x) &&
        isFiniteNum((pt as { y: unknown }).y)
    )
  );
}

export function isValidEditorPatch(patch: unknown): patch is EditorPatch {
  if (!patch || typeof patch !== 'object') return false;
  const p = patch as Record<string, unknown>;
  switch (p.type) {
    case 'set-layout':
      return typeof p.layout === 'string' && VALID_LAYOUTS.has(p.layout as LayoutId);
    case 'set-filter':
      return typeof p.filter === 'string' && VALID_FILTERS.has(p.filter as FilterId);
    case 'set-grain':
      return typeof p.grain === 'boolean';
    case 'set-frame':
      return (
        typeof p.frameTheme === 'string' &&
        VALID_FRAMES.has(p.frameTheme as FrameThemeId) &&
        (p.customFrameColor === undefined ||
          (typeof p.customFrameColor === 'string' &&
            HEX_COLOR_RE.test(p.customFrameColor)))
      );
    case 'set-caption':
      return (
        (p.title === undefined || (typeof p.title === 'string' && p.title.length <= 200)) &&
        (p.showDate === undefined || typeof p.showDate === 'boolean') &&
        (p.dateText === undefined || (typeof p.dateText === 'string' && p.dateText.length <= 64)) &&
        (p.captionFont === undefined || isValidCaptionFont(p.captionFont)) &&
        (p.pressMasthead === undefined ||
          (typeof p.pressMasthead === 'string' && p.pressMasthead.length <= 48)) &&
        (p.pressHeadline === undefined ||
          (typeof p.pressHeadline === 'string' && p.pressHeadline.length <= 80)) &&
        (p.pressDateline === undefined ||
          (typeof p.pressDateline === 'string' && p.pressDateline.length <= 64)) &&
        (p.pressSubline === undefined ||
          (typeof p.pressSubline === 'string' && p.pressSubline.length <= 96))
      );
    case 'sticker-add':
      return isValidSticker(p.sticker);
    case 'sticker-update': {
      if (typeof p.id !== 'string' || p.id.length === 0 || p.id.length > 64) {
        return false;
      }
      if (!p.changes || typeof p.changes !== 'object') return false;
      const c = p.changes as Record<string, unknown>;
      return (
        (c.stickerId === undefined ||
          (typeof c.stickerId === 'string' && c.stickerId.length > 0 && c.stickerId.length <= 64)) &&
        (c.x === undefined || isFiniteNum(c.x)) &&
        (c.y === undefined || isFiniteNum(c.y)) &&
        (c.scale === undefined || isFiniteNum(c.scale)) &&
        (c.rotation === undefined || isFiniteNum(c.rotation)) &&
        (c.customSrc === undefined || isValidCustomSrc(c.customSrc)) &&
        (c.customAspect === undefined || isValidCustomAspect(c.customAspect))
      );
    }
    case 'sticker-remove':
    case 'doodle-remove':
      return typeof p.id === 'string' && p.id.length > 0 && p.id.length <= 64;
    case 'doodle-add':
      return isValidDoodleStroke(p.stroke);
    case 'doodle-clear':
      return true;
    case 'replace-state': {
      const st = p.state as Record<string, unknown> | undefined;
      return (
        Boolean(st) &&
        typeof st === 'object' &&
        typeof st.layout === 'string' &&
        VALID_LAYOUTS.has(st.layout as LayoutId) &&
        typeof st.filter === 'string' &&
        VALID_FILTERS.has(st.filter as FilterId) &&
        typeof st.frameTheme === 'string' &&
        VALID_FRAMES.has(st.frameTheme as FrameThemeId) &&
        (st.customFrameColor === undefined ||
          (typeof st.customFrameColor === 'string' &&
            HEX_COLOR_RE.test(st.customFrameColor))) &&
        typeof st.grain === 'boolean' &&
        Array.isArray(st.stickers) &&
        st.stickers.length <= MAX_STICKERS &&
        st.stickers.every(isValidSticker) &&
        st.stickers.filter(
          (s) => (s as Record<string, unknown>).customSrc !== undefined
        ).length <= MAX_CUSTOM_STICKERS &&
        Array.isArray(st.doodles) &&
        st.doodles.length <= MAX_DOODLES &&
        st.doodles.every(isValidDoodleStroke) &&
        typeof st.title === 'string' &&
        st.title.length <= 200 &&
        typeof st.showDate === 'boolean' &&
        typeof st.dateText === 'string' &&
        st.dateText.length <= 64 &&
        isValidCaptionFont(st.captionFont) &&
        (st.pressMasthead === undefined ||
          (typeof st.pressMasthead === 'string' && st.pressMasthead.length <= 48)) &&
        (st.pressHeadline === undefined ||
          (typeof st.pressHeadline === 'string' && st.pressHeadline.length <= 80)) &&
        (st.pressDateline === undefined ||
          (typeof st.pressDateline === 'string' && st.pressDateline.length <= 64)) &&
        (st.pressSubline === undefined ||
          (typeof st.pressSubline === 'string' && st.pressSubline.length <= 96))
      );
    }
    default:
      return false;
  }
}

function applyAutoPressIdentity(state: RoomState): void {
  const ordered = [...state.participants].sort((a, b) => a.seat - b.seat);
  if (state.editor.title === 'KOMA STUDIO') {
    const autoTitle = buildAutoStripTitle(ordered);
    if (autoTitle !== 'KOMA STUDIO') {
      state.editor = { ...state.editor, title: autoTitle };
    }
  }
  if (!state.editor.pressDateline) {
    const autoDateline = buildAutoDateline(ordered);
    if (autoDateline) {
      state.editor = { ...state.editor, pressDateline: autoDateline };
    }
  }
}

function pickPrompts(count: number, random: () => number): string[] {
  const pool = [...DUO_POSE_PROMPTS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, Math.max(0, count));
}

export class RoomManager {
  // shortcut: in-memory Map room store (single Node process, lost on restart); upgrade to Redis + Socket.io Redis adapter for multi-instance horizontal scaling.
  private readonly rooms = new Map<string, InternalRoom>();
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly maxRooms: number;
  private readonly maxTotalShotBytes: number;

  constructor(options: RoomManagerOptions = {}) {
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
    this.maxRooms = options.maxRooms ?? DEFAULT_MAX_ROOMS;
    const envCap = Number.parseInt(
      process.env.KOMA_MAX_ROOM_SHOT_BYTES ?? '',
      10
    );
    this.maxTotalShotBytes =
      options.maxTotalShotBytes ??
      (Number.isFinite(envCap) && envCap > 0
        ? envCap
        : DEFAULT_MAX_TOTAL_SHOT_BYTES);
  }

  private allocateCode(): string {
    for (let attempt = 0; attempt < 32; attempt++) {
      const candidate = generateRoomCode();
      if (!this.rooms.has(candidate)) return candidate;
    }
    throw new Error('Unable to allocate unique room code');
  }

  private getInternal(code: string): InternalRoom | null {
    const normalized = normalizeRoomCode(code);
    if (!ROOM_CODE_RE.test(normalized)) return null;
    return this.rooms.get(normalized) ?? null;
  }

  getRoom(code: string): RoomState | null {
    return this.getInternal(code)?.state ?? null;
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  getTotalShotBytes(): number {
    let total = 0;
    for (const entry of this.rooms.values()) {
      total += estimateRoomShotBytes(entry);
    }
    return total;
  }

  getActiveCountdown(code: string): CountdownStartPayload | null {
    const entry = this.getInternal(code);
    if (!entry || entry.state.phase !== 'shooting' || !entry.session) {
      return null;
    }
    return {
      code: entry.state.code,
      totalShots: entry.session.totalShots,
      countdownSec: entry.session.countdownSec,
      shotTimestamps: entry.session.shotTimestamps,
      prompts: entry.session.prompts,
      startedAt: entry.session.startedAt,
    };
  }

  createRoom(
    hostId: string,
    hostName?: string,
    settingsPatch?: Partial<BoothSettings>,
    hostCity?: string,
    preferredCode?: string
  ): RoomState {
    if (this.rooms.size >= this.maxRooms) {
      this.cleanupDisconnectedRooms();
      this.cleanupStaleRooms();
      if (this.rooms.size >= this.maxRooms) {
        throw new RoomCapacityError();
      }
    }
    const normalizedPreferred =
      typeof preferredCode === 'string' ? normalizeRoomCode(preferredCode) : '';
    const code =
      ROOM_CODE_RE.test(normalizedPreferred) && !this.rooms.has(normalizedPreferred)
        ? normalizedPreferred
        : this.allocateCode();
    const now = this.now();
    const settings = createDefaultBoothSettings(
      sanitizeBoothSettingsPatch(settingsPatch)
    );
    const editor = createDefaultEditorState({ layout: settings.layout });
    const cleanedCity = sanitizeCity(hostCity);
    const host: Participant = {
      id: hostId,
      name: sanitizeParticipantName(hostName, 'Host'),
      ...(cleanedCity ? { city: cleanedCity } : {}),
      seat: 0,
      ready: false,
      connected: true,
    };

    const state: RoomState = {
      code,
      phase: 'lobby',
      participants: [host],
      settings,
      shots: [],
      selectedIndices: [],
      editor,
      createdAt: now,
      updatedAt: now,
    };

    this.rooms.set(code, { state, session: null });
    return state;
  }

  joinRoom(
    code: string,
    participantId: string,
    name?: string,
    city?: string
  ): JoinRoomResult {
    const normalized = normalizeRoomCode(code);
    if (!ROOM_CODE_RE.test(normalized)) {
      return { ok: false, error: 'INVALID_CODE' };
    }
    const entry = this.rooms.get(normalized);
    if (!entry) {
      return { ok: false, error: 'NOT_FOUND' };
    }

    const { state } = entry;
    const now = this.now();
    const existing = state.participants.find((p) => p.id === participantId);

    if (existing) {
      existing.connected = true;
      if (typeof name === 'string' && name.trim().length > 0) {
        existing.name = sanitizeParticipantName(name, existing.name);
      }
      const cleanedCity = sanitizeCity(city);
      if (cleanedCity) {
        existing.city = cleanedCity;
      }
      state.updatedAt = now;
      return { ok: true, room: state, participant: existing, rejoined: true };
    }

    if (state.participants.length >= 2) {
      return { ok: false, error: 'ROOM_FULL' };
    }

    const seat: 0 | 1 = state.participants.some((p) => p.seat === 0) ? 1 : 0;
    const fallbackName = seat === 0 ? 'Host' : 'Guest';
    const cleanedCity = sanitizeCity(city);
    const participant: Participant = {
      id: participantId,
      name: sanitizeParticipantName(name, fallbackName),
      ...(cleanedCity ? { city: cleanedCity } : {}),
      seat,
      ready: false,
      connected: true,
    };

    state.participants.push(participant);
    state.updatedAt = now;
    return { ok: true, room: state, participant, rejoined: false };
  }

  updateParticipantProfile(
    code: string,
    participantId: string,
    profile: { name?: unknown; city?: unknown; mirrored?: unknown }
  ): RoomState | null {
    const entry = this.getInternal(code);
    if (!entry) return null;

    const participant = entry.state.participants.find(
      (p) => p.id === participantId
    );
    if (!participant) return null;

    if (profile && typeof profile === 'object') {
      if (profile.name !== undefined && typeof profile.name === 'string') {
        const fallbackName = participant.seat === 0 ? 'Host' : 'Guest';
        participant.name = sanitizeParticipantName(profile.name, fallbackName);
      }
      if (profile.city !== undefined) {
        const cleanedCity = sanitizeCity(profile.city);
        if (cleanedCity) {
          participant.city = cleanedCity;
        } else {
          delete participant.city;
        }
      }
      if (typeof profile.mirrored === 'boolean') {
        participant.mirrored = profile.mirrored;
      }
    }

    entry.state.updatedAt = this.now();
    return entry.state;
  }

  leaveRoom(
    code: string,
    participantId: string
  ): { room: RoomState | null; removed: boolean } {
    const entry = this.getInternal(code);
    if (!entry) return { room: null, removed: false };

    const { state } = entry;
    const before = state.participants.length;
    state.participants = state.participants.filter((p) => p.id !== participantId);
    const removed = state.participants.length !== before;

    if (!removed) return { room: state, removed: false };

    if (state.participants.length === 0) {
      this.rooms.delete(state.code);
      return { room: null, removed: true };
    }

    if (state.phase === 'lobby') {
      for (const p of state.participants) {
        p.ready = false;
      }
    }
    state.updatedAt = this.now();
    return { room: state, removed: true };
  }

  setConnected(
    code: string,
    participantId: string,
    connected: boolean
  ): RoomState | null {
    const entry = this.getInternal(code);
    if (!entry) return null;

    const participant = entry.state.participants.find((p) => p.id === participantId);
    if (!participant) return null;

    participant.connected = connected;
    if (!connected && entry.state.phase === 'lobby') {
      participant.ready = false;
    }
    entry.state.updatedAt = this.now();
    return entry.state;
  }

  swapSeats(code: string): RoomState | null {
    const entry = this.getInternal(code);
    if (!entry || entry.state.phase !== 'lobby') return null;

    for (const p of entry.state.participants) {
      p.seat = p.seat === 0 ? 1 : 0;
      p.ready = false;
    }
    entry.state.updatedAt = this.now();
    return entry.state;
  }

  updateSettings(
    code: string,
    patch: Partial<BoothSettings>
  ): RoomState | null {
    const entry = this.getInternal(code);
    if (!entry || entry.state.phase !== 'lobby') return null;

    const sanitized = sanitizeBoothSettingsPatch(patch);
    const { state } = entry;
    const prev = state.settings;
    const shootSettingsChanged =
      (sanitized.layout !== undefined && sanitized.layout !== prev.layout) ||
      (sanitized.captureMode !== undefined &&
        sanitized.captureMode !== prev.captureMode) ||
      (sanitized.countdownSec !== undefined &&
        sanitized.countdownSec !== prev.countdownSec) ||
      (sanitized.splitScene !== undefined &&
        sanitized.splitScene !== prev.splitScene) ||
      (sanitized.useAiBg !== undefined && sanitized.useAiBg !== prev.useAiBg);

    state.settings = { ...prev, ...sanitized };

    if (state.phase === 'lobby' && shootSettingsChanged) {
      for (const p of state.participants) {
        p.ready = false;
      }
    }

    if (sanitized.layout !== undefined) {
      state.editor = { ...state.editor, layout: sanitized.layout };
      const maxSelect = getRequiredShotCount(sanitized.layout);
      if (state.selectedIndices.length > maxSelect) {
        state.selectedIndices = state.selectedIndices.slice(0, maxSelect);
      }
    }

    state.updatedAt = this.now();
    return state;
  }

  setReady(
    code: string,
    participantId: string,
    ready: boolean
  ): ReadyResult | null {
    const entry = this.getInternal(code);
    if (!entry) return null;

    const { state } = entry;
    const participant = state.participants.find((p) => p.id === participantId);
    if (!participant) return null;

    if (state.phase !== 'lobby') {
      return { room: state };
    }

    participant.ready = Boolean(ready);
    const now = this.now();
    state.updatedAt = now;

    const bothReady =
      state.participants.length === 2 &&
      state.participants.every((p) => p.connected && p.ready);

    if (!bothReady) {
      return { room: state };
    }

    const totalShots =
      state.settings.captureMode === '6-pick-4'
        ? 6
        : getRequiredShotCount(state.settings.layout);
    const firstShot = now + 1200 + state.settings.countdownSec * 1000;
    const interval = state.settings.countdownSec * 1000 + 1600;
    const shotTimestamps = Array.from(
      { length: totalShots },
      (_, idx) => firstShot + idx * interval
    );
    const prompts = state.settings.posePrompts
      ? pickPrompts(totalShots, this.random)
      : [];

    state.phase = 'shooting';
    state.shots = [];
    state.selectedIndices = [];
    state.updatedAt = now;

    entry.session = {
      totalShots,
      countdownSec: state.settings.countdownSec,
      shotTimestamps,
      prompts,
      startedAt: now,
      pendingFrames: new Map(),
    };

    return {
      room: state,
      countdown: {
        code: state.code,
        totalShots,
        countdownSec: state.settings.countdownSec,
        shotTimestamps,
        prompts,
        startedAt: now,
      },
    };
  }

  submitFrame(input: SubmitFrameInput): SubmitFrameResult | null {
    const entry = this.getInternal(input.code);
    if (!entry) return null;

    const { state } = entry;
    if (state.phase !== 'shooting') return null;

    const participant = state.participants.find(
      (p) => p.id === input.participantId
    );
    if (!participant) return null;

    const totalShots =
      entry.session?.totalShots ??
      (state.settings.captureMode === '6-pick-4'
        ? 6
        : getRequiredShotCount(state.settings.layout));

    if (
      !Number.isInteger(input.shotIndex) ||
      input.shotIndex < 0 ||
      input.shotIndex >= totalShots
    ) {
      return null;
    }

    // Already paired for this shot index: ignore duplicate gracefully.
    if (state.shots.some((s) => s.index === input.shotIndex)) {
      return { room: state, shot: null, allShotsComplete: false };
    }

    if (!entry.session) {
      entry.session = {
        totalShots,
        countdownSec: state.settings.countdownSec,
        shotTimestamps: [],
        prompts: [],
        startedAt: this.now(),
        pendingFrames: new Map(),
      };
    }

    const sideFrame: PendingSideFrame = {
      dataUrl: input.dataUrl,
      ...(input.liveFrames && input.liveFrames.length > 0
        ? { liveFrames: input.liveFrames }
        : {}),
    };

    const incomingBytes = estimateSideFrameBytes(sideFrame);
    if (this.getTotalShotBytes() + incomingBytes > this.maxTotalShotBytes) {
      this.cleanupDisconnectedRooms();
      this.cleanupStaleRooms();
      if (this.getTotalShotBytes() + incomingBytes > this.maxTotalShotBytes) {
        return null;
      }
    }

    const slot = entry.session.pendingFrames.get(input.shotIndex) ?? {};

    if (participant.seat === 0) {
      slot.left = sideFrame;
    } else {
      slot.right = sideFrame;
    }
    entry.session.pendingFrames.set(input.shotIndex, slot);

    const now = this.now();
    state.updatedAt = now;

    if (!slot.left || !slot.right) {
      return { room: state, shot: null, allShotsComplete: false };
    }

    const leftLiveFrames =
      slot.left.liveFrames && slot.left.liveFrames.length > 0
        ? slot.left.liveFrames
        : undefined;
    const rightLiveFrames =
      slot.right.liveFrames && slot.right.liveFrames.length > 0
        ? slot.right.liveFrames
        : undefined;
    const prompt = entry.session.prompts[input.shotIndex];

    const shot: CapturedShot = {
      id: `shot-${input.shotIndex}-${nanoid(6)}`,
      index: input.shotIndex,
      dataUrl: slot.left.dataUrl,
      leftDataUrl: slot.left.dataUrl,
      rightDataUrl: slot.right.dataUrl,
      ...(leftLiveFrames ? { leftLiveFrames } : {}),
      ...(rightLiveFrames ? { rightLiveFrames } : {}),
      ...(prompt ? { prompt } : {}),
      createdAt: now,
    };

    entry.session.pendingFrames.delete(input.shotIndex);
    state.shots.push(shot);
    state.shots.sort((a, b) => a.index - b.index);

    const allShotsComplete = state.shots.length >= totalShots;
    if (allShotsComplete) {
      if (state.settings.captureMode === '6-pick-4') {
        state.phase = 'selecting';
        state.selectedIndices = [];
      } else {
        state.phase = 'editing';
        state.selectedIndices = state.shots.map((s) => s.index);
      }
      applyAutoPressIdentity(state);
      entry.session.pendingFrames.clear();
    }

    state.updatedAt = now;
    return { room: state, shot, allShotsComplete };
  }

  /**
   * Unblocks a Duo shooting session if one side drops frames or disconnects mid-shoot.
   * Advances with any completed paired shots, or resets cleanly to lobby if none paired.
   */
  finalizeShootingSession(code: string): RoomState | null {
    const entry = this.getInternal(code);
    if (!entry || entry.state.phase !== 'shooting') return null;

    const { state } = entry;
    entry.session?.pendingFrames.clear();

    if (state.shots.length === 0) {
      for (const p of state.participants) {
        p.ready = false;
      }
      state.phase = 'lobby';
      state.selectedIndices = [];
      entry.session = null;
    } else {
      const required = getRequiredShotCount(state.settings.layout);
      if (state.settings.captureMode === '6-pick-4' && state.shots.length > required) {
        state.phase = 'selecting';
        state.selectedIndices = [];
      } else {
        state.phase = 'editing';
        state.selectedIndices = state.shots.slice(0, required).map((s) => s.index);
      }
      applyAutoPressIdentity(state);
    }

    state.updatedAt = this.now();
    return state;
  }

  toggleSelection(code: string, shotIndex: number): RoomState | null {
    const entry = this.getInternal(code);
    if (!entry) return null;

    const { state } = entry;
    if (!Number.isInteger(shotIndex)) return null;
    if (!state.shots.some((s) => s.index === shotIndex)) return null;

    const existingPos = state.selectedIndices.indexOf(shotIndex);
    if (existingPos >= 0) {
      state.selectedIndices = state.selectedIndices.filter(
        (idx) => idx !== shotIndex
      );
    } else {
      const maxAllowed = getRequiredShotCount(state.settings.layout);
      if (state.selectedIndices.length >= maxAllowed) {
        return state;
      }
      state.selectedIndices = [...state.selectedIndices, shotIndex];
    }

    state.updatedAt = this.now();
    return state;
  }

  confirmSelection(code: string): RoomState | null {
    const entry = this.getInternal(code);
    if (!entry) return null;

    const { state } = entry;
    if (state.phase !== 'selecting') return null;

    const required = Math.min(
      getRequiredShotCount(state.settings.layout),
      state.shots.length
    );
    if (required === 0 || state.selectedIndices.length !== required) {
      return null;
    }

    state.phase = 'editing';
    state.updatedAt = this.now();
    return state;
  }

  setPhase(code: string, phase: RoomPhase): RoomState | null {
    if (!isValidRoomPhase(phase) || phase === 'shooting') return null;
    const entry = this.getInternal(code);
    if (!entry) return null;

    const { state } = entry;
    if (phase === 'lobby') {
      for (const p of state.participants) {
        p.ready = false;
      }
      state.shots = [];
      state.selectedIndices = [];
      entry.session = null;
    } else if (phase === 'selecting') {
      const validSet = new Set(state.shots.map((s) => s.index));
      const maxAllowed = getRequiredShotCount(state.settings.layout);
      state.selectedIndices = state.selectedIndices
        .filter((idx) => validSet.has(idx))
        .slice(0, maxAllowed);
    } else if (phase === 'editing') {
      if (state.selectedIndices.length === 0 && state.shots.length > 0) {
        const take = Math.min(
          getRequiredShotCount(state.settings.layout),
          state.shots.length
        );
        state.selectedIndices = state.shots.slice(0, take).map((s) => s.index);
      }
    }

    state.phase = phase;
    state.updatedAt = this.now();
    return state;
  }

  applyPatch(code: string, patch: EditorPatch): RoomState | null {
    const entry = this.getInternal(code);
    if (!entry) return null;

    if (patch.type === 'sticker-add') {
      const existing = entry.state.editor.stickers.find(
        (s) => s.id === patch.sticker.id
      );
      if (!existing && entry.state.editor.stickers.length >= MAX_STICKERS) {
        return null;
      }
      if (patch.sticker.customSrc !== undefined) {
        const addsNewCustom = !existing || existing.customSrc === undefined;
        if (addsNewCustom) {
          const customCount = entry.state.editor.stickers.filter(
            (s) => s.customSrc !== undefined
          ).length;
          if (customCount >= MAX_CUSTOM_STICKERS) {
            return null;
          }
        }
      }
    } else if (
      patch.type === 'sticker-update' &&
      patch.changes.customSrc !== undefined
    ) {
      const existing = entry.state.editor.stickers.find(
        (s) => s.id === patch.id
      );
      if (existing && existing.customSrc === undefined) {
        const customCount = entry.state.editor.stickers.filter(
          (s) => s.customSrc !== undefined
        ).length;
        if (customCount >= MAX_CUSTOM_STICKERS) {
          return null;
        }
      }
    } else if (patch.type === 'doodle-add') {
      const existing = entry.state.editor.doodles.some(
        (d) => d.id === patch.stroke.id
      );
      if (!existing && entry.state.editor.doodles.length >= MAX_DOODLES) {
        return null;
      }
    } else if (patch.type === 'replace-state') {
      if (
        patch.state.stickers.length > MAX_STICKERS ||
        patch.state.doodles.length > MAX_DOODLES
      ) {
        return null;
      }
      const customCount = patch.state.stickers.filter(
        (s) => s.customSrc !== undefined
      ).length;
      if (customCount > MAX_CUSTOM_STICKERS) {
        return null;
      }
    }

    entry.state.editor = applyEditorPatch(entry.state.editor, patch);
    if (patch.type === 'set-layout' || patch.type === 'replace-state') {
      const nextLayout = entry.state.editor.layout;
      entry.state.settings = { ...entry.state.settings, layout: nextLayout };
      // Fill newly exposed slots from available captured shots when expanding layouts in editing.
      if (entry.state.phase === 'editing' && entry.state.shots.length > 0) {
        const required = Math.min(
          getRequiredShotCount(nextLayout),
          entry.state.shots.length
        );
        if (entry.state.selectedIndices.length < required) {
          const picked = new Set(entry.state.selectedIndices);
          const next = [...entry.state.selectedIndices];
          for (const shot of entry.state.shots) {
            if (!picked.has(shot.index)) {
              picked.add(shot.index);
              next.push(shot.index);
              if (next.length >= required) break;
            }
          }
          entry.state.selectedIndices = next;
        }
      }
    }
    entry.state.updatedAt = this.now();
    return entry.state;
  }

  cleanupStaleRooms(maxIdleMs = 30 * 60 * 1000): string[] {
    const now = this.now();
    const removed: string[] = [];
    for (const [code, entry] of this.rooms.entries()) {
      if (now - entry.state.updatedAt > maxIdleMs) {
        this.rooms.delete(code);
        removed.push(code);
      }
    }
    return removed;
  }

  cleanupDisconnectedRooms(graceMs = DEFAULT_DISCONNECTED_GRACE_MS): string[] {
    const now = this.now();
    const removed: string[] = [];
    for (const [code, entry] of this.rooms.entries()) {
      const allDisconnected = entry.state.participants.every((p) => !p.connected);
      if (allDisconnected && now - entry.state.updatedAt > graceMs) {
        this.rooms.delete(code);
        removed.push(code);
      }
    }
    return removed;
  }

  /**
   * Exports lightweight metadata-only room snapshots (excluding multi-MB captured shots
   * and custom image stickers) so active rooms can survive single-node restarts.
   */
  exportRecoverableRooms(): RecoverableRoomSnapshot[] {
    const out: RecoverableRoomSnapshot[] = [];
    for (const { state } of this.rooms.values()) {
      if (state.participants.length === 0) continue;
      out.push({
        code: state.code,
        participants: state.participants.map((p) => ({
          id: p.id,
          name: p.name,
          ...(p.city ? { city: p.city } : {}),
          ...(p.mirrored !== undefined ? { mirrored: p.mirrored } : {}),
          seat: p.seat,
        })),
        settings: { ...state.settings },
        editor: {
          ...state.editor,
          stickers: state.editor.stickers.filter((s) => !s.customSrc),
        },
        createdAt: state.createdAt,
        updatedAt: state.updatedAt,
      });
    }
    return out;
  }

  /**
   * Hydrates non-expired room snapshots on startup in lobby state with connected=false.
   */
  hydrateRecoverableRooms(
    snapshots: unknown,
    maxAgeMs = DEFAULT_DISCONNECTED_GRACE_MS
  ): number {
    if (!Array.isArray(snapshots)) return 0;
    const now = this.now();
    let hydrated = 0;

    for (const raw of snapshots) {
      if (this.rooms.size >= this.maxRooms) break;
      if (!raw || typeof raw !== 'object') continue;
      const snap = raw as Partial<RecoverableRoomSnapshot>;
      if (typeof snap.code !== 'string') continue;

      const code = normalizeRoomCode(snap.code);
      if (!ROOM_CODE_RE.test(code) || this.rooms.has(code)) continue;

      const updatedAt =
        typeof snap.updatedAt === 'number' && Number.isFinite(snap.updatedAt)
          ? snap.updatedAt
          : 0;
      if (updatedAt <= 0 || now - updatedAt > maxAgeMs) continue;

      if (!Array.isArray(snap.participants) || snap.participants.length === 0) {
        continue;
      }

      const participants: Participant[] = [];
      const seenIds = new Set<string>();
      const seenSeats = new Set<0 | 1>();
      for (const rawP of snap.participants.slice(0, 2)) {
        if (!rawP || typeof rawP !== 'object') continue;
        const p = rawP as Partial<Participant>;
        if (
          typeof p.id !== 'string' ||
          p.id.trim().length === 0 ||
          p.id.length > 64 ||
          seenIds.has(p.id)
        ) {
          continue;
        }
        const seat: 0 | 1 =
          p.seat === 0 || p.seat === 1
            ? !seenSeats.has(p.seat)
              ? p.seat
              : p.seat === 0
                ? 1
                : 0
            : seenSeats.has(0)
              ? 1
              : 0;
        seenIds.add(p.id);
        seenSeats.add(seat);
        const cleanedCity = sanitizeCity(p.city);
        participants.push({
          id: p.id.trim(),
          name: sanitizeParticipantName(p.name, seat === 0 ? 'Host' : 'Guest'),
          ...(cleanedCity ? { city: cleanedCity } : {}),
          ...(typeof p.mirrored === 'boolean' ? { mirrored: p.mirrored } : {}),
          seat,
          ready: false,
          connected: false,
        });
      }
      if (participants.length === 0) continue;

      const settings = createDefaultBoothSettings(
        sanitizeBoothSettingsPatch(snap.settings)
      );
      const editor =
        snap.editor &&
        isValidEditorPatch({ type: 'replace-state', state: snap.editor })
          ? applyEditorPatch(createDefaultEditorState({ layout: settings.layout }), {
              type: 'replace-state',
              state: snap.editor,
            })
          : createDefaultEditorState({ layout: settings.layout });

      const createdAt =
        typeof snap.createdAt === 'number' && Number.isFinite(snap.createdAt)
          ? snap.createdAt
          : updatedAt;

      this.rooms.set(code, {
        state: {
          code,
          phase: 'lobby',
          participants,
          settings,
          shots: [],
          selectedIndices: [],
          editor: { ...editor, layout: settings.layout },
          createdAt,
          updatedAt,
        },
        session: null,
      });
      hydrated += 1;
    }

    return hydrated;
  }
}
