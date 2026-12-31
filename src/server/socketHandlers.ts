import { nanoid } from 'nanoid';
import type { Server as SocketIOServer, Socket } from 'socket.io';
import type {
  BoothSettings,
  ChatMessage,
  EditorPatch,
  PartnerCursor,
  ReactionEvent,
  RoomPhase,
} from '@/types/booth';
import {
  RoomCapacityError,
  RoomManager,
  isValidEditorPatch,
  isValidRoomPhase,
  normalizeRoomCode,
} from '@/server/roomManager';

const MAX_FRAME_STRING_LEN = Math.floor(2.5 * 1024 * 1024);
const MAX_LIVE_FRAMES = 12;
const MAX_CHAT_LEN = 280;
const MAX_EMOJI_LEN = 16;
const DEFAULT_SHOOT_GRACE_MS = 10_000;
const RASTER_IMAGE_DATA_URL_RE = /^data:image\/(?:jpeg|png|webp);base64,/i;

interface SocketSessionData {
  roomCode?: string;
  participantId?: string;
}

type AckFn = (response: Record<string, unknown>) => void;

export interface AttachSocketHandlersOptions {
  shootGraceMs?: number;
  onRoomsMutated?: () => void;
}

export function normalizeAllowedOrigins(raw: string | undefined): string[] {
  const out: string[] = [];
  for (const part of (raw ?? '').split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        out.push(parsed.origin);
      }
    } catch {
      // Ignore malformed origins (e.g. empty Railway domain ref 'https://') so same-origin fallback still works.
    }
  }
  return out;
}

export function isOriginAllowed(
  originHeader: string | undefined,
  hostHeader: string | undefined,
  allowedOrigins: string[]
): boolean {
  // Non-browser or same-origin requests without an Origin header are allowed
  if (!originHeader) return true;
  const normalizedOrigin = originHeader.trim().replace(/\/+$/, '');
  if (allowedOrigins.length > 0) {
    return allowedOrigins.includes(normalizedOrigin);
  }
  if (!hostHeader) return false;
  try {
    return new URL(normalizedOrigin).host.toLowerCase() === hostHeader.toLowerCase();
  } catch {
    return false;
  }
}

export function shouldTrustProxy(
  env: Record<string, string | undefined> = process.env
): boolean {
  if (env.TRUST_PROXY === '1') return true;
  if (env.TRUST_PROXY === '0') return false;
  return Boolean(env.RAILWAY_ENVIRONMENT);
}

export function getSocketClientIp(
  headers: Record<string, string | string[] | undefined>,
  remoteAddress: string | undefined,
  trustProxy = shouldTrustProxy()
): string {
  if (trustProxy) {
    const raw = headers['x-forwarded-for'];
    const forwarded = Array.isArray(raw) ? raw[raw.length - 1] : raw;
    if (forwarded) {
      const parts = forwarded
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const rightmost = parts[parts.length - 1];
      if (rightmost) return rightmost;
    }
    const rawReal = headers['x-real-ip'];
    const realIp = (Array.isArray(rawReal) ? rawReal[rawReal.length - 1] : rawReal)?.trim();
    if (realIp) return realIp;
  }
  return remoteAddress || 'unknown';
}

/**
 * Engine.IO invokes allowRequest both on initial handshake and on subsequent
 * polling -> WebSocket upgrades (?sid=...). Only new sessions count against the IP cap.
 */
export function isNewSocketSessionRequest(url: string | undefined): boolean {
  if (!url) return true;
  const qIndex = url.indexOf('?');
  if (qIndex < 0) return true;
  return !new URLSearchParams(url.slice(qIndex + 1)).has('sid');
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isImageDataUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    RASTER_IMAGE_DATA_URL_RE.test(value) &&
    value.length <= MAX_FRAME_STRING_LEN
  );
}

function respond(ack: unknown, payload: Record<string, unknown>): void {
  if (typeof ack === 'function') {
    (ack as AckFn)(payload);
  }
}

function isParticipantConnectedElsewhere(
  io: SocketIOServer,
  roomCode: string,
  participantId: string,
  excludeSocketId: string
): boolean {
  const socketIds = io.sockets.adapter.rooms.get(roomCode);
  if (!socketIds) return false;
  for (const sid of socketIds) {
    if (sid === excludeSocketId) continue;
    const peer = io.sockets.sockets.get(sid);
    if ((peer?.data as SocketSessionData | undefined)?.participantId === participantId) {
      return true;
    }
  }
  return false;
}

function createRateGuard(maxPerWindow: number, windowMs: number) {
  // shortcut: per-socket in-memory sliding window rate guard; upgrade to Redis rate limiter if scaling horizontally.
  const hits: number[] = [];
  return (): boolean => {
    const now = Date.now();
    while (hits.length > 0 && now - hits[0] > windowMs) {
      hits.shift();
    }
    if (hits.length >= maxPerWindow) return false;
    hits.push(now);
    return true;
  };
}

export function attachSocketHandlers(
  io: SocketIOServer,
  rooms: RoomManager,
  options: AttachSocketHandlersOptions = {}
): { clearTimers: () => void } {
  const shootGraceMs = options.shootGraceMs ?? DEFAULT_SHOOT_GRACE_MS;
  const notifyMutated = () => {
    options.onRoomsMutated?.();
  };
  const shootTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const clearShootTimer = (code: string) => {
    const existing = shootTimers.get(code);
    if (existing) {
      clearTimeout(existing);
      shootTimers.delete(code);
    }
  };

  const scheduleShootGrace = (code: string, lastShotTimestamp: number) => {
    clearShootTimer(code);
    const delayMs = Math.max(50, lastShotTimestamp - Date.now() + shootGraceMs);
    const timer = setTimeout(() => {
      shootTimers.delete(code);
      const finalized = rooms.finalizeShootingSession(code);
      if (finalized) {
        io.to(code).emit('room:state', finalized);
      }
    }, delayMs);
    timer.unref();
    shootTimers.set(code, timer);
  };

  io.on('connection', (socket: Socket) => {
    const data = socket.data as SocketSessionData;
    const allowCreate = createRateGuard(10, 60_000);
    const allowJoin = createRateGuard(30, 60_000);
    const allowProfile = createRateGuard(20, 60_000);
    const allowRoomAction = createRateGuard(60, 10_000);
    const allowFrame = createRateGuard(24, 60_000);
    const allowChat = createRateGuard(15, 10_000);
    const allowReaction = createRateGuard(30, 10_000);
    const allowPatch = createRateGuard(400, 5_000);
    const allowCursor = createRateGuard(400, 10_000);
    const allowSignal = createRateGuard(60, 10_000);

    const resolveMembership = (
      requestedCode?: unknown
    ): { code: string; participantId: string } | null => {
      if (!data.roomCode || !data.participantId) return null;
      if (
        typeof requestedCode === 'string' &&
        requestedCode.trim().length > 0 &&
        normalizeRoomCode(requestedCode) !== data.roomCode
      ) {
        return null;
      }
      return { code: data.roomCode, participantId: data.participantId };
    };

    const leavePreviousRoom = () => {
      if (!data.roomCode || !data.participantId) return;
      const prevCode = data.roomCode;
      const prevId = data.participantId;
      void socket.leave(prevCode);
      data.roomCode = undefined;
      data.participantId = undefined;
      if (!isParticipantConnectedElsewhere(io, prevCode, prevId, socket.id)) {
        const res = rooms.leaveRoom(prevCode, prevId);
        if (res.removed) notifyMutated();
        if (res.room) {
          io.to(prevCode).emit('room:state', res.room);
        } else {
          clearShootTimer(prevCode);
        }
      }
    };

    socket.on(
      'room:create',
      (
        payload: {
          participantId?: unknown;
          name?: unknown;
          city?: unknown;
          preferredCode?: unknown;
          settings?: Partial<BoothSettings>;
        } = {},
        ack?: AckFn
      ) => {
        if (!allowCreate()) {
          respond(ack, { ok: false, error: 'RATE_LIMITED' });
          return;
        }
        leavePreviousRoom();
        const participantId =
          typeof payload?.participantId === 'string' &&
          payload.participantId.trim().length > 0 &&
          payload.participantId.length <= 64
            ? payload.participantId.trim()
            : nanoid(12);
        const name = typeof payload?.name === 'string' ? payload.name : undefined;
        const city = typeof payload?.city === 'string' ? payload.city : undefined;
        const preferredCode =
          typeof payload?.preferredCode === 'string'
            ? payload.preferredCode
            : undefined;

        let room;
        try {
          room = rooms.createRoom(
            participantId,
            name,
            payload?.settings,
            city,
            preferredCode
          );
        } catch (err) {
          const errorCode =
            err instanceof RoomCapacityError ? 'SERVER_BUSY' : 'CREATE_FAILED';
          respond(ack, { ok: false, error: errorCode });
          return;
        }

        data.roomCode = room.code;
        data.participantId = participantId;
        void socket.join(room.code);
        notifyMutated();

        // Acknowledge caller before broadcasting room:state so client creation settles cleanly.
        respond(ack, { ok: true, room, participantId });
        io.to(room.code).emit('room:state', room);
      }
    );

    socket.on(
      'room:join',
      (
        payload: {
          code?: unknown;
          participantId?: unknown;
          name?: unknown;
          city?: unknown;
        } = {},
        ack?: AckFn
      ) => {
        if (!allowJoin()) {
          respond(ack, { ok: false, error: 'RATE_LIMITED' });
          return;
        }
        if (typeof payload?.code !== 'string') {
          respond(ack, { ok: false, error: 'INVALID_CODE' });
          return;
        }

        const participantId =
          typeof payload.participantId === 'string' &&
          payload.participantId.trim().length > 0 &&
          payload.participantId.length <= 64
            ? payload.participantId.trim()
            : nanoid(12);
        const name = typeof payload.name === 'string' ? payload.name : undefined;
        const city = typeof payload.city === 'string' ? payload.city : undefined;
        const normalizedCode = normalizeRoomCode(payload.code);

        if (data.roomCode && data.roomCode !== normalizedCode) {
          leavePreviousRoom();
        }

        const result = rooms.joinRoom(normalizedCode, participantId, name, city);
        if (!result.ok) {
          respond(ack, { ok: false, error: result.error });
          return;
        }

        data.roomCode = result.room.code;
        data.participantId = participantId;
        void socket.join(result.room.code);
        notifyMutated();

        const activeCountdown = result.rejoined
          ? rooms.getActiveCountdown(result.room.code)
          : null;
        respond(ack, {
          ok: true,
          room: result.room,
          participant: result.participant,
          participantId,
          rejoined: result.rejoined,
          ...(activeCountdown ? { countdown: activeCountdown } : {}),
        });
        io.to(result.room.code).emit('room:state', result.room);
        if (activeCountdown) {
          socket.emit('session:countdown-start', activeCountdown);
        }
      }
    );

    socket.on('room:leave', (_payload: { code?: unknown } = {}, ack?: AckFn) => {
      leavePreviousRoom();
      respond(ack, { ok: true });
    });

    socket.on(
      'room:update-profile',
      (
        payload: {
          code?: unknown;
          name?: unknown;
          city?: unknown;
          mirrored?: unknown;
        } = {},
        ack?: AckFn
      ) => {
        const member = resolveMembership(payload?.code);
        if (!member) {
          respond(ack, { ok: false, error: 'NOT_IN_ROOM' });
          return;
        }
        if (!allowProfile()) {
          respond(ack, { ok: false, error: 'RATE_LIMITED' });
          return;
        }
        if (
          (payload?.name !== undefined && typeof payload.name !== 'string') ||
          (payload?.city !== undefined &&
            payload.city !== null &&
            typeof payload.city !== 'string') ||
          (payload?.mirrored !== undefined &&
            typeof payload.mirrored !== 'boolean')
        ) {
          respond(ack, { ok: false, error: 'INVALID_REQUEST' });
          return;
        }
        const room = rooms.updateParticipantProfile(
          member.code,
          member.participantId,
          {
            name: payload?.name,
            city: payload?.city,
            mirrored: payload?.mirrored,
          }
        );
        if (!room) {
          respond(ack, { ok: false, error: 'NOT_FOUND' });
          return;
        }
        notifyMutated();
        io.to(member.code).emit('room:state', room);
        respond(ack, { ok: true, room });
      }
    );

    socket.on(
      'room:update-settings',
      (
        payload: {
          code?: unknown;
          settings?: Partial<BoothSettings>;
          patch?: Partial<BoothSettings>;
        } = {},
        ack?: AckFn
      ) => {
        const member = resolveMembership(payload?.code);
        const settingsPatch = payload?.settings ?? payload?.patch;
        if (!member || !settingsPatch || typeof settingsPatch !== 'object') {
          respond(ack, { ok: false, error: 'INVALID_REQUEST' });
          return;
        }
        if (!allowRoomAction()) {
          respond(ack, { ok: false, error: 'RATE_LIMITED' });
          return;
        }
        const room = rooms.updateSettings(member.code, settingsPatch);
        if (!room) {
          respond(ack, { ok: false, error: 'NOT_FOUND' });
          return;
        }
        notifyMutated();
        io.to(member.code).emit('room:state', room);
        respond(ack, { ok: true, room });
      }
    );

    socket.on(
      'room:swap-seats',
      (payload: { code?: unknown } = {}, ack?: AckFn) => {
        const member = resolveMembership(payload?.code);
        if (!member) {
          respond(ack, { ok: false, error: 'NOT_IN_ROOM' });
          return;
        }
        if (!allowRoomAction()) {
          respond(ack, { ok: false, error: 'RATE_LIMITED' });
          return;
        }
        const room = rooms.swapSeats(member.code);
        if (!room) {
          respond(ack, { ok: false, error: 'NOT_FOUND' });
          return;
        }
        notifyMutated();
        io.to(member.code).emit('room:state', room);
        respond(ack, { ok: true, room });
      }
    );

    socket.on(
      'room:set-ready',
      (payload: { code?: unknown; ready?: unknown } = {}, ack?: AckFn) => {
        const member = resolveMembership(payload?.code);
        if (!member || typeof payload?.ready !== 'boolean') {
          respond(ack, { ok: false, error: 'INVALID_REQUEST' });
          return;
        }
        if (!allowRoomAction()) {
          respond(ack, { ok: false, error: 'RATE_LIMITED' });
          return;
        }
        const res = rooms.setReady(member.code, member.participantId, payload.ready);
        if (!res) {
          respond(ack, { ok: false, error: 'NOT_FOUND' });
          return;
        }
        io.to(member.code).emit('room:state', res.room);
        if (res.countdown) {
          io.to(member.code).emit('session:countdown-start', res.countdown);
          const lastTs =
            res.countdown.shotTimestamps[res.countdown.shotTimestamps.length - 1] ??
            Date.now();
          scheduleShootGrace(member.code, lastTs);
        }
        respond(ack, { ok: true, room: res.room, countdown: res.countdown });
      }
    );

    socket.on(
      'room:set-phase',
      (payload: { code?: unknown; phase?: unknown } = {}, ack?: AckFn) => {
        const member = resolveMembership(payload?.code);
        if (
          !member ||
          !isValidRoomPhase(payload?.phase) ||
          payload.phase === 'shooting'
        ) {
          respond(ack, { ok: false, error: 'INVALID_REQUEST' });
          return;
        }
        if (!allowRoomAction()) {
          respond(ack, { ok: false, error: 'RATE_LIMITED' });
          return;
        }
        clearShootTimer(member.code);
        const room = rooms.setPhase(member.code, payload.phase as RoomPhase);
        if (!room) {
          respond(ack, { ok: false, error: 'NOT_FOUND' });
          return;
        }
        io.to(member.code).emit('room:state', room);
        respond(ack, { ok: true, room });
      }
    );

    socket.on(
      'clock:ping',
      (payload: { clientTime?: unknown } | number, ack?: AckFn) => {
        const raw =
          typeof payload === 'number'
            ? payload
            : typeof payload?.clientTime === 'number'
              ? payload.clientTime
              : Date.now();
        const clientTime = Number.isFinite(raw) ? raw : Date.now();
        respond(ack, { clientTime, serverTime: Date.now() });
      }
    );

    socket.on(
      'capture:frame',
      (
        payload: {
          code?: unknown;
          shotIndex?: unknown;
          dataUrl?: unknown;
          liveFrames?: unknown;
        } = {},
        ack?: AckFn
      ) => {
        const member = resolveMembership(payload?.code);
        if (!member) {
          respond(ack, { ok: false, error: 'INVALID_FRAME' });
          return;
        }
        if (!allowFrame()) {
          respond(ack, { ok: false, error: 'RATE_LIMITED' });
          return;
        }
        if (
          typeof payload?.shotIndex !== 'number' ||
          !Number.isInteger(payload.shotIndex) ||
          !isImageDataUrl(payload.dataUrl)
        ) {
          respond(ack, { ok: false, error: 'INVALID_FRAME' });
          return;
        }

        let liveFrames: string[] | undefined;
        if (payload.liveFrames !== undefined) {
          if (
            !Array.isArray(payload.liveFrames) ||
            payload.liveFrames.length > MAX_LIVE_FRAMES
          ) {
            respond(ack, { ok: false, error: 'INVALID_LIVE_FRAMES' });
            return;
          }
          let totalChars = payload.dataUrl.length;
          const validFrames: string[] = [];
          for (const frame of payload.liveFrames) {
            if (!isImageDataUrl(frame)) {
              respond(ack, { ok: false, error: 'INVALID_LIVE_FRAMES' });
              return;
            }
            totalChars += frame.length;
            if (totalChars > MAX_FRAME_STRING_LEN) {
              respond(ack, { ok: false, error: 'FRAME_TOO_LARGE' });
              return;
            }
            validFrames.push(frame);
          }
          liveFrames = validFrames;
        }

        const res = rooms.submitFrame({
          code: member.code,
          participantId: member.participantId,
          shotIndex: payload.shotIndex,
          dataUrl: payload.dataUrl,
          liveFrames,
        });

        if (!res) {
          respond(ack, { ok: false, error: 'FRAME_REJECTED' });
          return;
        }

        if (res.allShotsComplete) {
          clearShootTimer(member.code);
        }

        if (res.shot) {
          io.to(member.code).emit('capture:shot-ready', {
            code: member.code,
            shot: res.shot,
            allShotsComplete: res.allShotsComplete,
          });
          if (res.allShotsComplete) {
            io.to(member.code).emit('room:state', res.room);
          }
        }

        respond(ack, {
          ok: true,
          paired: Boolean(res.shot),
          allShotsComplete: res.allShotsComplete,
        });
      }
    );

    socket.on(
      'selection:toggle',
      (payload: { code?: unknown; shotIndex?: unknown } = {}, ack?: AckFn) => {
        const member = resolveMembership(payload?.code);
        if (
          !member ||
          typeof payload?.shotIndex !== 'number' ||
          !Number.isInteger(payload.shotIndex)
        ) {
          respond(ack, { ok: false, error: 'INVALID_REQUEST' });
          return;
        }
        if (!allowRoomAction()) {
          respond(ack, { ok: false, error: 'RATE_LIMITED' });
          return;
        }
        const room = rooms.toggleSelection(member.code, payload.shotIndex);
        if (!room) {
          respond(ack, { ok: false, error: 'NOT_FOUND' });
          return;
        }
        const delta = {
          code: member.code,
          selectedIndices: room.selectedIndices,
          phase: room.phase,
        };
        io.to(member.code).emit('room:selection', delta);
        respond(ack, { ok: true, ...delta });
      }
    );

    socket.on(
      'selection:confirm',
      (payload: { code?: unknown } = {}, ack?: AckFn) => {
        const member = resolveMembership(payload?.code);
        if (!member) {
          respond(ack, { ok: false, error: 'NOT_IN_ROOM' });
          return;
        }
        if (!allowRoomAction()) {
          respond(ack, { ok: false, error: 'RATE_LIMITED' });
          return;
        }
        const room = rooms.confirmSelection(member.code);
        if (!room) {
          respond(ack, { ok: false, error: 'SELECTION_INCOMPLETE' });
          return;
        }
        const delta = {
          code: member.code,
          selectedIndices: room.selectedIndices,
          phase: room.phase,
        };
        io.to(member.code).emit('room:selection', delta);
        respond(ack, { ok: true, ...delta });
      }
    );

    socket.on(
      'editor:patch',
      (payload: { code?: unknown; patch?: unknown } = {}, ack?: AckFn) => {
        const member = resolveMembership(payload?.code);
        const existingRoom = member ? rooms.getRoom(member.code) : null;
        if (!member || !isValidEditorPatch(payload?.patch)) {
          respond(ack, {
            ok: false,
            error: 'INVALID_PATCH',
            ...(existingRoom ? { editor: existingRoom.editor } : {}),
          });
          return;
        }
        if (!allowPatch()) {
          respond(ack, {
            ok: false,
            error: 'RATE_LIMITED',
            ...(existingRoom ? { editor: existingRoom.editor } : {}),
          });
          return;
        }
        let room;
        try {
          room = rooms.applyPatch(member.code, payload.patch as EditorPatch);
        } catch {
          respond(ack, {
            ok: false,
            error: 'INVALID_PATCH',
            ...(existingRoom ? { editor: existingRoom.editor } : {}),
          });
          return;
        }
        if (!room) {
          const current = rooms.getRoom(member.code);
          const patch = payload.patch as EditorPatch;
          const isCustomStickerPatch =
            (patch.type === 'sticker-add' &&
              patch.sticker.customSrc !== undefined) ||
            (patch.type === 'sticker-update' &&
              patch.changes.customSrc !== undefined);
          respond(ack, {
            ok: false,
            error: !current
              ? 'NOT_FOUND'
              : isCustomStickerPatch
                ? 'CUSTOM_STICKER_LIMIT'
                : 'EDITOR_LIMIT',
            ...(current ? { editor: current.editor } : {}),
          });
          return;
        }
        socket.to(member.code).emit('editor:patched', {
          code: member.code,
          patch: payload.patch,
          senderId: member.participantId,
          editor: room.editor,
          selectedIndices: room.selectedIndices,
        });
        respond(ack, {
          ok: true,
          editor: room.editor,
          selectedIndices: room.selectedIndices,
        });
      }
    );

    socket.on(
      'editor:cursor',
      (
        payload: {
          code?: unknown;
          x?: unknown;
          y?: unknown;
          active?: unknown;
        } = {}
      ) => {
        const member = resolveMembership(payload?.code);
        if (!member || !allowCursor()) return;
        const room = rooms.getRoom(member.code);
        const participant = room?.participants.find(
          (p) => p.id === member.participantId
        );
        if (!participant) return;

        const x =
          typeof payload.x === 'number' && Number.isFinite(payload.x)
            ? clamp(payload.x, 0, 1)
            : 0;
        const y =
          typeof payload.y === 'number' && Number.isFinite(payload.y)
            ? clamp(payload.y, 0, 1)
            : 0;
        const active = Boolean(payload.active);

        const cursor: PartnerCursor = {
          senderId: participant.id,
          name: participant.name,
          ...(participant.city ? { city: participant.city } : {}),
          seat: participant.seat,
          x,
          y,
          active,
        };
        socket.to(member.code).emit('editor:cursor', cursor);
      }
    );

    socket.on(
      'room:reaction',
      (payload: { code?: unknown; emoji?: unknown; x?: unknown } = {}, ack?: AckFn) => {
        const member = resolveMembership(payload?.code);
        if (!member || typeof payload?.emoji !== 'string') {
          respond(ack, { ok: false, error: 'INVALID_REACTION' });
          return;
        }
        if (!allowReaction()) {
          respond(ack, { ok: false, error: 'RATE_LIMITED' });
          return;
        }
        const emoji = payload.emoji.trim();
        if (emoji.length === 0 || emoji.length > MAX_EMOJI_LEN) {
          respond(ack, { ok: false, error: 'INVALID_REACTION' });
          return;
        }
        const x =
          typeof payload.x === 'number' && Number.isFinite(payload.x)
            ? clamp(payload.x, 0.05, 0.95)
            : 0.15 + Math.random() * 0.7;

        const reaction: ReactionEvent = {
          id: nanoid(8),
          emoji,
          senderId: member.participantId,
          x,
          createdAt: Date.now(),
        };
        io.to(member.code).emit('room:reaction', reaction);
        respond(ack, { ok: true, reaction });
      }
    );

    socket.on(
      'room:chat',
      (payload: { code?: unknown; text?: unknown } = {}, ack?: AckFn) => {
        const member = resolveMembership(payload?.code);
        if (!member || typeof payload?.text !== 'string') {
          respond(ack, { ok: false, error: 'INVALID_MESSAGE' });
          return;
        }
        if (!allowChat()) {
          respond(ack, { ok: false, error: 'RATE_LIMITED' });
          return;
        }
        const text = payload.text.replace(/[\u0000-\u001F\u007F]/g, '').trim();
        if (text.length === 0 || text.length > MAX_CHAT_LEN) {
          respond(ack, { ok: false, error: 'INVALID_MESSAGE' });
          return;
        }
        const room = rooms.getRoom(member.code);
        const participant = room?.participants.find(
          (p) => p.id === member.participantId
        );
        if (!participant) {
          respond(ack, { ok: false, error: 'NOT_IN_ROOM' });
          return;
        }

        const message: ChatMessage = {
          id: nanoid(8),
          senderId: participant.id,
          senderName: participant.name,
          text,
          createdAt: Date.now(),
        };
        io.to(member.code).emit('room:chat', message);
        respond(ack, { ok: true, message });
      }
    );

    socket.on(
      'webrtc:signal',
      (
        payload: {
          code?: unknown;
          type?: unknown;
          data?: unknown;
          description?: unknown;
          candidate?: unknown;
          signal?: unknown;
        } = {},
        ack?: AckFn
      ) => {
        const member = resolveMembership(payload?.code);
        const hasTypedSignal =
          (payload?.type === 'offer' ||
            payload?.type === 'answer' ||
            payload?.type === 'ice') &&
          payload.data !== undefined;
        const hasDirectSignal =
          payload?.description !== undefined ||
          payload?.candidate !== undefined ||
          payload?.signal !== undefined;

        if (!member || (!hasTypedSignal && !hasDirectSignal)) {
          respond(ack, { ok: false, error: 'INVALID_SIGNAL' });
          return;
        }
        if (!allowSignal()) {
          respond(ack, { ok: false, error: 'RATE_LIMITED' });
          return;
        }

        const forwarded: Record<string, unknown> = {
          senderId: member.participantId,
        };
        if (hasTypedSignal) {
          forwarded.type = payload.type;
          forwarded.data = payload.data;
        }
        if (payload.description !== undefined) {
          forwarded.description = payload.description;
        }
        if (payload.candidate !== undefined) {
          forwarded.candidate = payload.candidate;
        }
        if (payload.signal !== undefined) {
          forwarded.signal = payload.signal;
        }

        try {
          if (JSON.stringify(forwarded).length > 64_000) {
            respond(ack, { ok: false, error: 'SIGNAL_TOO_LARGE' });
            return;
          }
        } catch {
          respond(ack, { ok: false, error: 'INVALID_SIGNAL' });
          return;
        }

        socket.to(member.code).emit('webrtc:signal', forwarded);
        respond(ack, { ok: true });
      }
    );

    socket.on('disconnect', () => {
      if (!data.roomCode || !data.participantId) return;
      const roomCode = data.roomCode;
      const participantId = data.participantId;
      if (isParticipantConnectedElsewhere(io, roomCode, participantId, socket.id)) {
        return;
      }
      const room = rooms.setConnected(roomCode, participantId, false);
      if (room) {
        notifyMutated();
        io.to(roomCode).emit('room:state', room);
      }
    });
  });

  return {
    clearTimers: () => {
      for (const timer of shootTimers.values()) {
        clearTimeout(timer);
      }
      shootTimers.clear();
    },
  };
}
