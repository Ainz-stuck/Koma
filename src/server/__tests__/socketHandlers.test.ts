import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { Server as SocketIOServer } from 'socket.io';
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client';
import { RoomManager } from '@/server/roomManager';
import {
  attachSocketHandlers,
  getSocketClientIp,
  isNewSocketSessionRequest,
  isOriginAllowed,
  normalizeAllowedOrigins,
  shouldTrustProxy,
} from '@/server/socketHandlers';
import type { PartnerCursor, RoomState } from '@/types/booth';

interface TestHarness {
  url: string;
  rooms: RoomManager;
  connect: () => Promise<ClientSocket>;
  close: () => Promise<void>;
}

const activeHarnesses: TestHarness[] = [];

async function createHarness(opts?: {
  maxRooms?: number;
  maxTotalShotBytes?: number;
  shootGraceMs?: number;
  now?: () => number;
}): Promise<TestHarness> {
  const httpServer: HttpServer = createServer();
  const io = new SocketIOServer(httpServer, { maxHttpBufferSize: 15e6 });
  const rooms = new RoomManager({
    maxRooms: opts?.maxRooms,
    maxTotalShotBytes: opts?.maxTotalShotBytes,
    now: opts?.now,
  });
  const { clearTimers } = attachSocketHandlers(io, rooms, {
    shootGraceMs: opts?.shootGraceMs ?? 200,
  });

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  const port = (httpServer.address() as AddressInfo).port;
  const url = `http://127.0.0.1:${port}`;
  const clients: ClientSocket[] = [];

  const harness: TestHarness = {
    url,
    rooms,
    async connect() {
      const client = createClient(url, {
        transports: ['websocket'],
        reconnection: false,
      });
      clients.push(client);
      await new Promise<void>((resolve, reject) => {
        client.once('connect', () => resolve());
        client.once('connect_error', reject);
      });
      return client;
    },
    async close() {
      clearTimers();
      for (const c of clients) {
        c.disconnect();
      }
      await new Promise<void>((resolve) => io.close(() => resolve()));
      httpServer.close();
    },
  };

  activeHarnesses.push(harness);
  return harness;
}

function emitAck<T = Record<string, unknown>>(
  socket: ClientSocket,
  event: string,
  payload: unknown
): Promise<T> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: T) => resolve(res));
  });
}

afterEach(async () => {
  while (activeHarnesses.length > 0) {
    const h = activeHarnesses.pop();
    if (h) await h.close();
  }
});

describe('attachSocketHandlers', () => {
  it('rejects malformed replace-state and NaN sticker patches without crashing the server', async () => {
    const h = await createHarness();
    const host = await h.connect();

    const created = await emitAck<{ ok: boolean; room: RoomState }>(
      host,
      'room:create',
      { name: 'Mina' }
    );
    expect(created.ok).toBe(true);
    const code = created.room.code;

    // Previously crashed Node with TypeError in sanitizeStroke (doodles[0].points undefined)
    const badReplace = await emitAck<{ ok: boolean; error?: string }>(
      host,
      'editor:patch',
      {
        code,
        patch: {
          type: 'replace-state',
          state: {
            layout: 'strip-1x4',
            filter: 'original',
            frameTheme: 'ivory-classic',
            grain: false,
            stickers: [],
            doodles: [{}],
            title: 'x',
            showDate: true,
            dateText: '2026.12.26',
            captionFont: 'serif',
          },
        },
      }
    );
    expect(badReplace).toMatchObject({ ok: false, error: 'INVALID_PATCH' });
    expect((badReplace as { editor?: unknown }).editor).toBeDefined();

    // Non-finite numbers in sticker-update are rejected
    const badUpdate = await emitAck<{ ok: boolean; error?: string }>(
      host,
      'editor:patch',
      {
        code,
        patch: {
          type: 'sticker-update',
          id: 's1',
          changes: { x: null, scale: 'huge' },
        },
      }
    );
    expect(badUpdate).toMatchObject({ ok: false, error: 'INVALID_PATCH' });

    // Server stays healthy and still processes valid patches
    const valid = await emitAck<{ ok: boolean }>(host, 'editor:patch', {
      code,
      patch: { type: 'set-filter', filter: 'warm-film' },
    });
    expect(valid.ok).toBe(true);
  });

  it('blocks cross-room spoofing and enforces room capacity & creation rate limits', async () => {
    const h = await createHarness({ maxRooms: 2 });
    const a = await h.connect();
    const b = await h.connect();
    const c = await h.connect();

    const roomA = await emitAck<{ ok: boolean; room: RoomState }>(a, 'room:create', {});
    const roomB = await emitAck<{ ok: boolean; room: RoomState }>(b, 'room:create', {});
    expect(roomA.ok).toBe(true);
    expect(roomB.ok).toBe(true);

    // 3rd room hits maxRooms cap cleanly
    const roomC = await emitAck<{ ok: boolean; error?: string }>(c, 'room:create', {});
    expect(roomC).toEqual({ ok: false, error: 'SERVER_BUSY' });

    // Socket A cannot patch Room B by passing Room B's code
    const spoof = await emitAck<{ ok: boolean; error?: string }>(a, 'editor:patch', {
      code: roomB.room.code,
      patch: { type: 'set-filter', filter: 'noir-1930' },
    });
    expect(spoof).toEqual({ ok: false, error: 'INVALID_PATCH' });
    expect(h.rooms.getRoom(roomB.room.code)?.editor.filter).toBe('original');

    // Creation rate limit trips after 10 calls on one socket
    const spammer = await h.connect();
    let sawRateLimited = false;
    for (let i = 0; i < 12; i++) {
      const res = await emitAck<{ ok: boolean; error?: string }>(
        spammer,
        'room:create',
        {}
      );
      if (res.error === 'RATE_LIMITED') {
        sawRateLimited = true;
        break;
      }
    }
    expect(sawRateLimited).toBe(true);
  });

  it('auto-finalizes a stalled Duo shoot via grace timeout when one partner drops frames', async () => {
    // Use a clock slightly behind Date.now() so the scheduled shotTimestamp is already in the past
    const h = await createHarness({
      shootGraceMs: 60,
      now: () => Date.now() - 30_000,
    });
    const host = await h.connect();
    const guest = await h.connect();

    const created = await emitAck<{ ok: boolean; room: RoomState }>(
      host,
      'room:create',
      { settings: { layout: 'strip-1x4', captureMode: 'direct', countdownSec: 3 } }
    );
    const code = created.room.code;
    await emitAck(guest, 'room:join', { code });

    const finalizedPromise = new Promise<RoomState>((resolve) => {
      host.on('room:state', (state: RoomState) => {
        if (state.phase === 'editing') resolve(state);
      });
    });

    await emitAck(host, 'room:set-ready', { code, ready: true });
    await emitAck(guest, 'room:set-ready', { code, ready: true });

    // Pair shot 0, then drop shots 1..3 completely
    await emitAck(host, 'capture:frame', {
      code,
      shotIndex: 0,
      dataUrl: 'data:image/jpeg;base64,L0',
    });
    await emitAck(guest, 'capture:frame', {
      code,
      shotIndex: 0,
      dataUrl: 'data:image/jpeg;base64,R0',
    });

    // Grace timer should unstick the room into 'editing' with the 1 paired shot
    const finalized = await finalizedPromise;
    expect(finalized.phase).toBe('editing');
    expect(finalized.shots).toHaveLength(1);
    expect(finalized.selectedIndices).toEqual([0]);
  });

  it('re-emits countdown on mid-shoot rejoin, blocks set-phase(shooting), and rejects SVG data URLs', async () => {
    const h = await createHarness({ shootGraceMs: 5_000 });
    const host = await h.connect();
    const guest = await h.connect();

    const created = await emitAck<{
      ok: boolean;
      room: RoomState;
      participantId: string;
    }>(host, 'room:create', { settings: { layout: 'strip-1x4', captureMode: 'direct' } });
    const code = created.room.code;

    // Direct set-phase('shooting') is rejected
    const badPhase = await emitAck<{ ok: boolean; error?: string }>(
      host,
      'room:set-phase',
      { code, phase: 'shooting' }
    );
    expect(badPhase).toEqual({ ok: false, error: 'INVALID_REQUEST' });

    const joined = await emitAck<{
      ok: boolean;
      participantId: string;
    }>(guest, 'room:join', { code });

    await emitAck(host, 'room:set-ready', { code, ready: true });
    await emitAck(guest, 'room:set-ready', { code, ready: true });

    // SVG data URLs are rejected on capture:frame
    const svgReject = await emitAck<{ ok: boolean; error?: string }>(
      host,
      'capture:frame',
      { code, shotIndex: 0, dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+' }
    );
    expect(svgReject).toEqual({ ok: false, error: 'INVALID_FRAME' });

    // Guest drops and rejoins mid-shoot -> receives active countdown schedule again
    guest.disconnect();
    const guestReconnected = await h.connect();
    const countdownPromise = new Promise<{ totalShots: number }>((resolve) => {
      guestReconnected.once('session:countdown-start', (plan: { totalShots: number }) =>
        resolve(plan)
      );
    });
    const rejoined = await emitAck<{
      ok: boolean;
      rejoined: boolean;
      countdown?: { totalShots: number };
    }>(guestReconnected, 'room:join', {
      code,
      participantId: joined.participantId,
    });
    expect(rejoined.ok).toBe(true);
    expect(rejoined.rejoined).toBe(true);
    expect(rejoined.countdown?.totalShots).toBe(4);
    expect((await countdownPromise).totalShots).toBe(4);
  });

  it('broadcasts room:update-profile live, includes city in editor:cursor, and validates custom sticker patches', async () => {
    const h = await createHarness();
    const host = await h.connect();
    const guest = await h.connect();

    const created = await emitAck<{ ok: boolean; room: RoomState }>(
      host,
      'room:create',
      { name: 'Mina', city: 'Seoul' }
    );
    expect(created.ok).toBe(true);
    expect(created.room.participants[0].city).toBe('Seoul');
    const code = created.room.code;

    const joined = await emitAck<{ ok: boolean; room: RoomState }>(
      guest,
      'room:join',
      { code, name: 'Joon', city: 'NYC' }
    );
    expect(joined.ok).toBe(true);
    expect(joined.room.participants[1].city).toBe('NYC');

    // Live room:update-profile broadcasts updated room:state to partner
    const partnerUpdate = new Promise<RoomState>((resolve) => {
      guest.once('room:state', (state: RoomState) => resolve(state));
    });
    const profAck = await emitAck<{ ok: boolean; room: RoomState }>(
      host,
      'room:update-profile',
      { code, name: 'Mina Kim', city: 'Busan', mirrored: false }
    );
    expect(profAck.ok).toBe(true);
    const broadcasted = await partnerUpdate;
    expect(broadcasted.participants[0]).toMatchObject({
      name: 'Mina Kim',
      city: 'Busan',
      mirrored: false,
    });

    // editor:cursor includes participant city
    const cursorPromise = new Promise<PartnerCursor>((resolve) => {
      guest.once('editor:cursor', (c: PartnerCursor) => resolve(c));
    });
    host.emit('editor:cursor', { code, x: 0.4, y: 0.6, active: true });
    const cursor = await cursorPromise;
    expect(cursor).toMatchObject({
      name: 'Mina Kim',
      city: 'Busan',
      x: 0.4,
      y: 0.6,
      active: true,
    });

    // Valid customSrc sticker relays to partner
    const validCustom = 'data:image/webp;base64,UklGRh4AAABXRUJQ';
    const patchedPromise = new Promise<{ editor: RoomState['editor'] }>((resolve) => {
      guest.once('editor:patched', (evt: { editor: RoomState['editor'] }) => resolve(evt));
    });
    const addOk = await emitAck<{ ok: boolean }>(host, 'editor:patch', {
      code,
      patch: {
        type: 'sticker-add',
        sticker: {
          id: 'cust-1',
          stickerId: 'custom',
          x: 0.5,
          y: 0.5,
          scale: 1.1,
          rotation: 5,
          customSrc: validCustom,
          customAspect: 1.25,
        },
      },
    });
    expect(addOk.ok).toBe(true);
    const relayed = await patchedPromise;
    expect(relayed.editor.stickers[0]).toMatchObject({
      id: 'cust-1',
      customSrc: validCustom,
      customAspect: 1.25,
    });

    // SVG customSrc sticker rejected
    const svgReject = await emitAck<{ ok: boolean; error?: string }>(
      host,
      'editor:patch',
      {
        code,
        patch: {
          type: 'sticker-add',
          sticker: {
            id: 'cust-svg',
            stickerId: 'custom',
            x: 0.5,
            y: 0.5,
            scale: 1,
            rotation: 0,
            customSrc: 'data:image/svg+xml;base64,PHN2Zy8+',
          },
        },
      }
    );
    expect(svgReject).toMatchObject({ ok: false, error: 'INVALID_PATCH' });

    // Oversized (>160 KB) customSrc sticker rejected
    const bigReject = await emitAck<{ ok: boolean; error?: string }>(
      host,
      'editor:patch',
      {
        code,
        patch: {
          type: 'sticker-add',
          sticker: {
            id: 'cust-big',
            stickerId: 'custom',
            x: 0.5,
            y: 0.5,
            scale: 1,
            rotation: 0,
            customSrc: `data:image/png;base64,${'A'.repeat(160_000)}`,
          },
        },
      }
    );
    expect(bigReject).toMatchObject({ ok: false, error: 'INVALID_PATCH' });

    // Out-of-range selection:toggle returns NOT_FOUND (not CUSTOM_STICKER_LIMIT)
    const missingShotToggle = await emitAck<{ ok: boolean; error?: string }>(
      host,
      'selection:toggle',
      { code, shotIndex: 99 }
    );
    expect(missingShotToggle).toEqual({ ok: false, error: 'NOT_FOUND' });

    // Exceeding 20 custom stickers on editor:patch returns CUSTOM_STICKER_LIMIT
    for (let i = 2; i <= 20; i++) {
      const ok = await emitAck<{ ok: boolean }>(host, 'editor:patch', {
        code,
        patch: {
          type: 'sticker-add',
          sticker: {
            id: `cust-${i}`,
            stickerId: 'custom',
            x: 0.5,
            y: 0.5,
            scale: 1,
            rotation: 0,
            customSrc: validCustom,
          },
        },
      });
      expect(ok.ok).toBe(true);
    }
    const overLimit = await emitAck<{
      ok: boolean;
      error?: string;
      editor?: RoomState['editor'];
    }>(host, 'editor:patch', {
      code,
      patch: {
        type: 'sticker-add',
        sticker: {
          id: 'cust-21',
          stickerId: 'custom',
          x: 0.5,
          y: 0.5,
          scale: 1,
          rotation: 0,
          customSrc: validCustom,
        },
      },
    });
    expect(overLimit.ok).toBe(false);
    expect(overLimit.error).toBe('CUSTOM_STICKER_LIMIT');
    // Rejection returns authoritative server editor so optimistic client rolls back cleanly
    expect(overLimit.editor?.stickers).toHaveLength(20);
  });

  it('enforces total in-memory shot byte cap and rate-limits excessive WebRTC signaling', async () => {
    const h = await createHarness({ maxTotalShotBytes: 300 });
    const host = await h.connect();
    const guest = await h.connect();

    const created = await emitAck<{ ok: boolean; room: RoomState }>(
      host,
      'room:create',
      { name: 'Host' }
    );
    const code = created.room.code;
    await emitAck(guest, 'room:join', { code, name: 'Guest' });
    await emitAck(host, 'room:set-ready', { code, ready: true });
    await emitAck(guest, 'room:set-ready', { code, ready: true });

    // Oversized frame beyond maxTotalShotBytes is rejected cleanly
    const bigFrame = `data:image/jpeg;base64,${'A'.repeat(400)}`;
    const rejected = await emitAck<{ ok: boolean; error?: string }>(
      host,
      'capture:frame',
      { code, shotIndex: 0, dataUrl: bigFrame }
    );
    expect(rejected).toEqual({ ok: false, error: 'FRAME_REJECTED' });
    expect(h.rooms.getTotalShotBytes()).toBe(0);

    // Excessive WebRTC signals hit RATE_LIMITED
    let hitLimit = false;
    for (let i = 0; i < 65; i++) {
      const res = await emitAck<{ ok: boolean; error?: string }>(
        host,
        'webrtc:signal',
        { code, type: 'ice', data: { candidate: `c-${i}` } }
      );
      if (!res.ok && res.error === 'RATE_LIMITED') {
        hitLimit = true;
        break;
      }
    }
    expect(hitLimit).toBe(true);
  });

  it('validates Socket.IO origins, trailing slashes, client IPs, and sid upgrade requests', () => {
    const allowed = normalizeAllowedOrigins(
      'https://koma.app/, https://duo.koma.app///, https://, not-a-url, ftp://bad.example'
    );
    expect(allowed).toEqual(['https://koma.app', 'https://duo.koma.app']);
    expect(normalizeAllowedOrigins('https://')).toEqual([]);

    expect(isOriginAllowed('https://koma.app', 'other.host', allowed)).toBe(true);
    expect(isOriginAllowed('https://evil.example', 'koma.app', allowed)).toBe(false);
    expect(isOriginAllowed('https://koma.app', 'koma.app', [])).toBe(true);
    expect(isOriginAllowed('https://evil.example', 'koma.app', [])).toBe(false);
    expect(isOriginAllowed(undefined, 'koma.app', [])).toBe(true);

    expect(
      getSocketClientIp({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8' }, '127.0.0.1', false)
    ).toBe('127.0.0.1');
    expect(
      getSocketClientIp({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8' }, '127.0.0.1', true)
    ).toBe('5.6.7.8');
    expect(
      getSocketClientIp({ 'x-real-ip': '9.9.9.9' }, '127.0.0.1', true)
    ).toBe('9.9.9.9');

    expect(shouldTrustProxy({})).toBe(false);
    expect(shouldTrustProxy({ TRUST_PROXY: '1' })).toBe(true);
    expect(shouldTrustProxy({ RAILWAY_ENVIRONMENT: 'production' })).toBe(true);
    expect(
      shouldTrustProxy({ RAILWAY_ENVIRONMENT: 'production', TRUST_PROXY: '0' })
    ).toBe(false);

    expect(isNewSocketSessionRequest('/socket.io/?EIO=4&transport=polling')).toBe(true);
    expect(
      isNewSocketSessionRequest('/socket.io/?EIO=4&transport=websocket&sid=abc123')
    ).toBe(false);
  });

  it('delivers room:create ack before room:state and supports host preferredCode recovery', async () => {
    let mutations = 0;
    const httpServer: HttpServer = createServer();
    const io = new SocketIOServer(httpServer, { maxHttpBufferSize: 15e6 });
    const rooms = new RoomManager();
    const { clearTimers } = attachSocketHandlers(io, rooms, {
      onRoomsMutated: () => {
        mutations += 1;
      },
    });
    await new Promise<void>((resolve) =>
      httpServer.listen(0, '127.0.0.1', () => resolve())
    );
    const port = (httpServer.address() as AddressInfo).port;
    const client = createClient(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
      reconnection: false,
    });
    const other = createClient(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
      reconnection: false,
    });

    try {
      await Promise.all([
        new Promise<void>((res, rej) => {
          client.once('connect', () => res());
          client.once('connect_error', rej);
        }),
        new Promise<void>((res, rej) => {
          other.once('connect', () => res());
          other.once('connect_error', rej);
        }),
      ]);

      const order: string[] = [];
      const stateSeen = new Promise<void>((resolve) => {
        client.once('room:state', () => {
          order.push('room:state');
          resolve();
        });
      });

      const created = await new Promise<{
        ok: boolean;
        room: RoomState;
        participantId: string;
      }>((resolve) => {
        client.emit(
          'room:create',
          { name: 'Mina', preferredCode: 'MSF4L' },
          (res: { ok: boolean; room: RoomState; participantId: string }) => {
            order.push('ack');
            resolve(res);
          }
        );
      });
      await stateSeen;

      expect(created.ok).toBe(true);
      expect(created.room.code).toBe('MSF4L');
      expect(order).toEqual(['ack', 'room:state']);
      expect(mutations).toBeGreaterThanOrEqual(1);

      // Second client cannot hijack active MSF4L via preferredCode
      const second = await emitAck<{ ok: boolean; room: RoomState }>(
        other,
        'room:create',
        { name: 'Other', preferredCode: 'MSF4L' }
      );
      expect(second.ok).toBe(true);
      expect(second.room.code).not.toBe('MSF4L');
    } finally {
      clearTimers();
      client.disconnect();
      other.disconnect();
      await new Promise<void>((resolve) => io.close(() => resolve()));
      httpServer.close();
    }
  });
});
