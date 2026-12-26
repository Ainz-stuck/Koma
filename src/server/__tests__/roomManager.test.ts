import { describe, expect, it } from 'vitest';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  RoomManager,
  isValidRoomCode,
  normalizeRoomCode,
} from '@/server/roomManager';

function createClock(start = 1_700_000_000_000) {
  let current = start;
  return {
    now: () => current,
    advance: (ms: number) => {
      current += ms;
    },
  };
}

describe('RoomManager', () => {
  it('generates unambiguous 5-character room codes and normalizes lookups', () => {
    const rm = new RoomManager();
    const seen = new Set<string>();

    for (let i = 0; i < 40; i++) {
      const room = rm.createRoom(`host-${i}`, 'Mina');
      expect(room.code).toHaveLength(ROOM_CODE_LENGTH);
      for (const ch of room.code) {
        expect(ROOM_CODE_ALPHABET).toContain(ch);
      }
      expect(room.code).not.toMatch(/[01IO]/);
      expect(isValidRoomCode(room.code)).toBe(true);
      seen.add(room.code);
    }

    expect(seen.size).toBe(40);
    const firstCode = [...seen][0];
    expect(normalizeRoomCode(`  ${firstCode.toLowerCase()}  `)).toBe(firstCode);
    expect(rm.getRoom(` ${firstCode.toLowerCase()} `)?.code).toBe(firstCode);
  });

  it('enforces max 2 participants, supports rejoin by participantId, and swaps seats', () => {
    const clock = createClock();
    const rm = new RoomManager({ now: clock.now });

    const room = rm.createRoom('p-host', '  Sora\n\t  ');
    expect(room.participants).toHaveLength(1);
    expect(room.participants[0]).toMatchObject({
      id: 'p-host',
      name: 'Sora',
      seat: 0,
      ready: false,
      connected: true,
    });

    const joinGuest = rm.joinRoom(room.code.toLowerCase(), 'p-guest', 'Joon');
    expect(joinGuest.ok).toBe(true);
    if (!joinGuest.ok) throw new Error('expected join ok');
    expect(joinGuest.rejoined).toBe(false);
    expect(joinGuest.participant.seat).toBe(1);
    expect(joinGuest.room.participants).toHaveLength(2);

    const third = rm.joinRoom(room.code, 'p-extra', 'Third');
    expect(third).toEqual({ ok: false, error: 'ROOM_FULL' });

    expect(rm.joinRoom('BAD', 'p-extra')).toEqual({
      ok: false,
      error: 'INVALID_CODE',
    });
    expect(rm.joinRoom('ZZZZZ', 'p-extra')).toEqual({
      ok: false,
      error: 'NOT_FOUND',
    });

    // Disconnect then rejoin with same participantId
    rm.setConnected(room.code, 'p-guest', false);
    expect(rm.getRoom(room.code)?.participants[1].connected).toBe(false);

    const rejoined = rm.joinRoom(room.code, 'p-guest', 'Joonie');
    expect(rejoined.ok).toBe(true);
    if (!rejoined.ok) throw new Error('expected rejoin ok');
    expect(rejoined.rejoined).toBe(true);
    expect(rejoined.participant.connected).toBe(true);
    expect(rejoined.participant.seat).toBe(1);
    expect(rejoined.participant.name).toBe('Joonie');

    // Swap seats
    clock.advance(500);
    const swapped = rm.swapSeats(room.code);
    expect(swapped?.participants.find((p) => p.id === 'p-host')?.seat).toBe(1);
    expect(swapped?.participants.find((p) => p.id === 'p-guest')?.seat).toBe(0);
    expect(swapped?.updatedAt).toBe(clock.now());
  });

  it('syncs editor.layout when settings.layout changes and ignores invalid fields', () => {
    const rm = new RoomManager();
    const room = rm.createRoom('host', 'Host');

    const updated = rm.updateSettings(room.code, {
      layout: 'strip-1x3',
      countdownSec: 5,
      captureMode: 'direct',
      splitScene: 'paris-cafe',
      useAiBg: true,
      // @ts-expect-error testing untrusted runtime input
      style: 'invalid-style',
    });

    expect(updated?.settings.layout).toBe('strip-1x3');
    expect(updated?.editor.layout).toBe('strip-1x3');
    expect(updated?.settings.countdownSec).toBe(5);
    expect(updated?.settings.captureMode).toBe('direct');
    expect(updated?.settings.splitScene).toBe('paris-cafe');
    expect(updated?.settings.useAiBg).toBe(true);
    expect(updated?.settings.style).toBe('classic');
  });

  it('waits for both connected participants to be ready before computing deterministic shotTimestamps', () => {
    const clock = createClock(10_000);
    const rm = new RoomManager({ now: clock.now, random: () => 0.25 });

    const room = rm.createRoom('host', 'Host', {
      captureMode: '6-pick-4',
      countdownSec: 3,
      posePrompts: true,
    });
    rm.joinRoom(room.code, 'guest', 'Guest');

    // Only host ready -> stays in lobby
    const r1 = rm.setReady(room.code, 'host', true);
    expect(r1?.room.phase).toBe('lobby');
    expect(r1?.countdown).toBeUndefined();

    // If host disconnects in lobby, ready resets
    rm.setConnected(room.code, 'host', false);
    expect(rm.getRoom(room.code)?.participants[0].ready).toBe(false);

    // Reconnect host, set both ready
    rm.setConnected(room.code, 'host', true);
    rm.setReady(room.code, 'host', true);
    clock.advance(2000); // now = 12000
    const r2 = rm.setReady(room.code, 'guest', true);

    expect(r2?.room.phase).toBe('shooting');
    expect(r2?.countdown).toBeDefined();
    expect(r2?.countdown?.totalShots).toBe(6);
    expect(r2?.countdown?.prompts).toHaveLength(6);
    expect(new Set(r2?.countdown?.prompts).size).toBe(6);

    // firstShot = 12000 + 1200 + 3000 = 16200, interval = 3000 + 1600 = 4600
    expect(r2?.countdown?.shotTimestamps).toEqual([
      16_200,
      20_800,
      25_400,
      30_000,
      34_600,
      39_200,
    ]);
  });

  it('pairs left/right frames per shotIndex and transitions 6-pick-4 -> selecting -> editing', () => {
    const clock = createClock(50_000);
    const rm = new RoomManager({ now: clock.now });

    const room = rm.createRoom('host', 'Host', {
      layout: 'strip-1x3',
      captureMode: '6-pick-4',
      countdownSec: 3,
      posePrompts: true,
    });
    rm.joinRoom(room.code, 'guest', 'Guest');
    rm.setReady(room.code, 'host', true);
    rm.setReady(room.code, 'guest', true);

    // Pair shot 1 before shot 0 to verify ordering
    const half1 = rm.submitFrame({
      code: room.code,
      participantId: 'guest',
      shotIndex: 1,
      dataUrl: 'data:image/jpeg;base64,RIGHT1',
      liveFrames: ['data:image/jpeg;base64,RLIVE1'],
    });
    expect(half1?.shot).toBeNull();
    expect(half1?.allShotsComplete).toBe(false);

    const paired1 = rm.submitFrame({
      code: room.code,
      participantId: 'host',
      shotIndex: 1,
      dataUrl: 'data:image/jpeg;base64,LEFT1',
      liveFrames: ['data:image/jpeg;base64,LLIVE1'],
    });
    expect(paired1?.shot).toMatchObject({
      index: 1,
      dataUrl: 'data:image/jpeg;base64,LEFT1',
      leftDataUrl: 'data:image/jpeg;base64,LEFT1',
      rightDataUrl: 'data:image/jpeg;base64,RIGHT1',
      liveFrames: ['data:image/jpeg;base64,LLIVE1'],
      leftLiveFrames: ['data:image/jpeg;base64,LLIVE1'],
      rightLiveFrames: ['data:image/jpeg;base64,RLIVE1'],
    });
    expect(paired1?.allShotsComplete).toBe(false);

    // Duplicate submit on shot 1 is ignored
    const dup = rm.submitFrame({
      code: room.code,
      participantId: 'host',
      shotIndex: 1,
      dataUrl: 'data:image/jpeg;base64,DUP',
    });
    expect(dup?.shot).toBeNull();

    // Shot 0 where only right sends liveFrames -> leftLiveFrames stays undefined
    rm.submitFrame({
      code: room.code,
      participantId: 'host',
      shotIndex: 0,
      dataUrl: 'data:image/jpeg;base64,L0',
    });
    const shot0Res = rm.submitFrame({
      code: room.code,
      participantId: 'guest',
      shotIndex: 0,
      dataUrl: 'data:image/jpeg;base64,R0',
      liveFrames: ['data:image/jpeg;base64,RLIVE0'],
    });
    expect(shot0Res?.shot?.leftLiveFrames).toBeUndefined();
    expect(shot0Res?.shot?.rightLiveFrames).toEqual([
      'data:image/jpeg;base64,RLIVE0',
    ]);
    expect(shot0Res?.shot?.liveFrames).toEqual([
      'data:image/jpeg;base64,RLIVE0',
    ]);

    // Complete remaining shots 2, 3, 4, 5
    for (const idx of [2, 3, 4, 5]) {
      rm.submitFrame({
        code: room.code,
        participantId: 'host',
        shotIndex: idx,
        dataUrl: `data:image/jpeg;base64,L${idx}`,
      });
      const res = rm.submitFrame({
        code: room.code,
        participantId: 'guest',
        shotIndex: idx,
        dataUrl: `data:image/jpeg;base64,R${idx}`,
      });
      expect(res?.shot?.index).toBe(idx);
      expect(res?.allShotsComplete).toBe(idx === 5);
    }

    const afterShoot = rm.getRoom(room.code)!;
    expect(afterShoot.phase).toBe('selecting');
    expect(afterShoot.shots.map((s) => s.index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(afterShoot.selectedIndices).toEqual([]);

    // Layout is strip-1x3 -> max 3 selections
    rm.toggleSelection(room.code, 4);
    rm.toggleSelection(room.code, 1);
    expect(rm.confirmSelection(room.code)).toBeNull(); // only 2 selected

    rm.toggleSelection(room.code, 5);
    rm.toggleSelection(room.code, 0); // 4th ignored because max is 3
    expect(rm.getRoom(room.code)?.selectedIndices).toEqual([4, 1, 5]);

    // Unselect 1, select 2
    rm.toggleSelection(room.code, 1);
    rm.toggleSelection(room.code, 2);
    expect(rm.getRoom(room.code)?.selectedIndices).toEqual([4, 5, 2]);

    const confirmed = rm.confirmSelection(room.code);
    expect(confirmed?.phase).toBe('editing');
  });

  it('auto-transitions direct capture mode straight to editing with all indices selected', () => {
    const rm = new RoomManager();
    const room = rm.createRoom('host', 'Host', {
      layout: 'polaroid-1x1',
      captureMode: 'direct',
      posePrompts: false,
    });
    rm.joinRoom(room.code, 'guest', 'Guest');
    rm.setReady(room.code, 'host', true);
    const start = rm.setReady(room.code, 'guest', true);
    expect(start?.countdown?.totalShots).toBe(1);
    expect(start?.countdown?.prompts).toEqual([]);

    rm.submitFrame({
      code: room.code,
      participantId: 'host',
      shotIndex: 0,
      dataUrl: 'data:image/jpeg;base64,L0',
    });
    const finalRes = rm.submitFrame({
      code: room.code,
      participantId: 'guest',
      shotIndex: 0,
      dataUrl: 'data:image/jpeg;base64,R0',
    });

    expect(finalRes?.allShotsComplete).toBe(true);
    expect(finalRes?.room.phase).toBe('editing');
    expect(finalRes?.room.selectedIndices).toEqual([0]);
  });

  it('applies editor patches, resets state when returning to lobby, and cleans up stale/empty rooms', () => {
    const clock = createClock(100_000);
    const rm = new RoomManager({ now: clock.now });

    const roomA = rm.createRoom('hostA', 'A');
    const roomB = rm.createRoom('hostB', 'B');
    rm.joinRoom(roomA.code, 'guestA', 'G');

    clock.advance(1000);
    const patched = rm.applyPatch(roomA.code, {
      type: 'set-filter',
      filter: 'warm-film',
    });
    expect(patched?.editor.filter).toBe('warm-film');
    expect(patched?.updatedAt).toBe(101_000);

    const layoutPatched = rm.applyPatch(roomA.code, {
      type: 'set-layout',
      layout: 'grid-2x2',
    });
    expect(layoutPatched?.editor.layout).toBe('grid-2x2');
    expect(layoutPatched?.settings.layout).toBe('grid-2x2');

    rm.applyPatch(roomA.code, {
      type: 'sticker-add',
      sticker: {
        id: 'st-1',
        stickerId: 'heart',
        x: 0.5,
        y: 0.25,
        scale: 1.2,
        rotation: 15,
      },
    });
    expect(rm.getRoom(roomA.code)?.editor.stickers).toHaveLength(1);

    // Start shoot then reset to lobby
    rm.setReady(roomA.code, 'hostA', true);
    rm.setReady(roomA.code, 'guestA', true);
    expect(rm.getRoom(roomA.code)?.phase).toBe('shooting');

    const reset = rm.setPhase(roomA.code, 'lobby');
    expect(reset?.phase).toBe('lobby');
    expect(reset?.participants.every((p) => !p.ready)).toBe(true);
    expect(reset?.shots).toEqual([]);
    expect(reset?.selectedIndices).toEqual([]);

    // Leave deletes room when empty
    const leftB = rm.leaveRoom(roomB.code, 'hostB');
    expect(leftB).toEqual({ room: null, removed: true });
    expect(rm.getRoom(roomB.code)).toBeNull();

    // Disconnected grace cleanup
    rm.setConnected(roomA.code, 'hostA', false);
    rm.setConnected(roomA.code, 'guestA', false);
    clock.advance(60_000);
    expect(rm.cleanupDisconnectedRooms(120_000)).toEqual([]);
    clock.advance(61_000);
    expect(rm.cleanupDisconnectedRooms(120_000)).toEqual([roomA.code]);

    // Stale idle cleanup
    const roomC = rm.createRoom('hostC', 'C');
    clock.advance(31 * 60 * 1000);
    expect(rm.cleanupStaleRooms(30 * 60 * 1000)).toEqual([roomC.code]);
    expect(rm.getRoomCount()).toBe(0);
  });

  it('handles all finalizeShootingSession branches, rejects direct setPhase(shooting), and exposes active countdown', () => {
    const rm = new RoomManager();

    // 1. Direct setPhase('shooting') is rejected
    const r0 = rm.createRoom('h0', 'H0');
    expect(rm.setPhase(r0.code, 'shooting')).toBeNull();
    expect(rm.getActiveCountdown(r0.code)).toBeNull();

    // 2. Zero paired shots -> resets cleanly to lobby with ready=false
    rm.joinRoom(r0.code, 'g0', 'G0');
    rm.setReady(r0.code, 'h0', true);
    const start0 = rm.setReady(r0.code, 'g0', true);
    expect(rm.getActiveCountdown(r0.code)).toEqual(start0?.countdown);

    const resetLobby = rm.finalizeShootingSession(r0.code);
    expect(resetLobby?.phase).toBe('lobby');
    expect(resetLobby?.participants.every((p) => !p.ready)).toBe(true);
    expect(rm.getActiveCountdown(r0.code)).toBeNull();

    // 3. Partial 6-pick-4 with 5 paired shots (> 4 required) -> advances to selecting
    const r1 = rm.createRoom('h1', 'H1', {
      layout: 'strip-1x4',
      captureMode: '6-pick-4',
    });
    rm.joinRoom(r1.code, 'g1', 'G1');
    rm.setReady(r1.code, 'h1', true);
    rm.setReady(r1.code, 'g1', true);
    for (let i = 0; i < 5; i++) {
      rm.submitFrame({
        code: r1.code,
        participantId: 'h1',
        shotIndex: i,
        dataUrl: `data:image/jpeg;base64,L${i}`,
      });
      rm.submitFrame({
        code: r1.code,
        participantId: 'g1',
        shotIndex: i,
        dataUrl: `data:image/jpeg;base64,R${i}`,
      });
    }
    const toSelect = rm.finalizeShootingSession(r1.code);
    expect(toSelect?.phase).toBe('selecting');
    expect(toSelect?.shots).toHaveLength(5);
    expect(toSelect?.selectedIndices).toEqual([]);
  });
});
