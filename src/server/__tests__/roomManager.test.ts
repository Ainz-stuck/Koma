import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildAutoDateline,
  buildAutoStripTitle,
} from '@/lib/profile';
import {
  DEFAULT_DISCONNECTED_GRACE_MS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  RoomManager,
  isValidEditorPatch,
  isValidRoomCode,
  normalizeRoomCode,
  sanitizeCity,
} from '@/server/roomManager';
import { isValidShareId } from '@/lib/shareStore';
import {
  createRoomSnapshotSaver,
  getRoomsSnapshotPath,
  loadRoomSnapshots,
} from '@/server/roomPersistence';
import {
  applyEditorPatch,
  createDefaultEditorState,
  getRequiredShotCount,
} from '@/types/booth';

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
      leftLiveFrames: ['data:image/jpeg;base64,LLIVE1'],
      rightLiveFrames: ['data:image/jpeg;base64,RLIVE1'],
    });
    // Duo shots avoid duplicating leftLiveFrames into shot.liveFrames over the wire
    expect(paired1?.shot?.liveFrames).toBeUndefined();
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
    expect(shot0Res?.shot?.liveFrames).toBeUndefined();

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

  it('sanitizes city & profile updates, syncs poseGuide/new layouts/frames, and auto-populates title & dateline', () => {
    const rm = new RoomManager();

    expect(getRequiredShotCount('newspaper-front')).toBe(3);
    expect(getRequiredShotCount('magazine-cover')).toBe(1);
    expect(sanitizeCity('  Seoul\n\t ')).toBe('Seoul');
    expect(sanitizeCity('   ')).toBeUndefined();
    expect(buildAutoStripTitle([{ name: 'Host' }, { name: 'Guest' }])).toBe('KOMA STUDIO');
    expect(buildAutoStripTitle([{ name: 'Mina' }])).toBe('Mina');
    expect(buildAutoStripTitle([{ name: 'Mina' }, { name: 'Joon' }])).toBe('Mina & Joon');
    expect(buildAutoDateline([{ city: 'Seoul' }])).toBe('SEOUL · SOLO EDITION');
    expect(buildAutoDateline([{ city: 'Seoul' }, { city: 'NYC' }])).toBe('SEOUL ↔ NYC');
    expect(buildAutoDateline([{}])).toBe('');

    const room = rm.createRoom(
      'host',
      'Host',
      { layout: 'magazine-cover', captureMode: 'direct', poseGuide: 'half-heart' },
      '  Seoul\u0007 '
    );
    expect(room.settings.poseGuide).toBe('half-heart');
    expect(room.settings.layout).toBe('magazine-cover');
    expect(room.participants[0].city).toBe('Seoul');

    // Invalid poseGuide ignored, valid poseGuide synced
    rm.updateSettings(room.code, {
      // @ts-expect-error testing untrusted runtime input
      poseGuide: 'invalid-guide',
    });
    expect(rm.getRoom(room.code)?.settings.poseGuide).toBe('half-heart');
    rm.updateSettings(room.code, { poseGuide: 'pinky-promise' });
    expect(rm.getRoom(room.code)?.settings.poseGuide).toBe('pinky-promise');

    // Join with city & update profile live
    const joined = rm.joinRoom(room.code, 'guest', 'Guest', 'NYC');
    expect(joined.ok).toBe(true);
    if (!joined.ok) throw new Error('expected join ok');
    expect(joined.participant.city).toBe('NYC');

    const updated = rm.updateParticipantProfile(room.code, 'host', {
      name: '  Mina\n',
      city: 'Busan',
    });
    expect(updated?.participants[0]).toMatchObject({ name: 'Mina', city: 'Busan' });
    rm.updateParticipantProfile(room.code, 'guest', { name: 'Joon', city: 'Tokyo' });

    // Complete 1-shot magazine-cover shoot -> auto-populates editor.title & pressDateline
    rm.setReady(room.code, 'host', true);
    rm.setReady(room.code, 'guest', true);
    rm.submitFrame({
      code: room.code,
      participantId: 'host',
      shotIndex: 0,
      dataUrl: 'data:image/jpeg;base64,L0',
    });
    const done = rm.submitFrame({
      code: room.code,
      participantId: 'guest',
      shotIndex: 0,
      dataUrl: 'data:image/jpeg;base64,R0',
    });
    expect(done?.allShotsComplete).toBe(true);
    expect(done?.room.editor.title).toBe('Mina & Joon');
    expect(done?.room.editor.pressDateline).toBe('BUSAN ↔ TOKYO');

    // Clearing city works cleanly
    const cleared = rm.updateParticipantProfile(room.code, 'host', { city: '   ' });
    expect(cleared?.participants[0].city).toBeUndefined();

    // New frame themes & editorial press caption fields validate cleanly
    expect(
      isValidEditorPatch({ type: 'set-frame', frameTheme: 'thermal-receipt' })
    ).toBe(true);
    expect(
      isValidEditorPatch({ type: 'set-frame', frameTheme: 'cherry-blossom' })
    ).toBe(true);
    expect(
      isValidEditorPatch({ type: 'set-frame', frameTheme: 'pressed-botanical' })
    ).toBe(true);
    expect(
      isValidEditorPatch({
        type: 'set-caption',
        pressMasthead: 'THE KOMA TIMES',
        pressHeadline: 'Midnight in Seoul',
        pressDateline: 'SEOUL ↔ NYC',
        pressSubline: 'Special late edition',
      })
    ).toBe(true);
    expect(
      isValidEditorPatch({
        type: 'set-caption',
        pressMasthead: 'X'.repeat(49),
      })
    ).toBe(false);

    // finalizeShootingSession also populates auto title/dateline when default
    const r2 = rm.createRoom(
      'h2',
      'Hana',
      { layout: 'newspaper-front', captureMode: 'direct' },
      'Kyoto'
    );
    rm.joinRoom(r2.code, 'g2', 'Ken', 'Paris');
    rm.setReady(r2.code, 'h2', true);
    rm.setReady(r2.code, 'g2', true);
    rm.submitFrame({
      code: r2.code,
      participantId: 'h2',
      shotIndex: 0,
      dataUrl: 'data:image/jpeg;base64,L0',
    });
    rm.submitFrame({
      code: r2.code,
      participantId: 'g2',
      shotIndex: 0,
      dataUrl: 'data:image/jpeg;base64,R0',
    });
    const finalized = rm.finalizeShootingSession(r2.code);
    expect(finalized?.editor.title).toBe('Hana & Ken');
    expect(finalized?.editor.pressDateline).toBe('KYOTO ↔ PARIS');
  });

  it('validates customSrc stickers, rejects SVG/oversized payloads, and enforces max 20 custom stickers per room', () => {
    const rm = new RoomManager();
    const room = rm.createRoom('host', 'Mina');
    const validPng = 'data:image/png;base64,iVBORw0KGgo=';
    const validWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQ';

    // Valid custom PNG sticker accepted
    expect(
      isValidEditorPatch({
        type: 'sticker-add',
        sticker: {
          id: 'c-1',
          stickerId: 'custom',
          x: 0.5,
          y: 0.5,
          scale: 1,
          rotation: 0,
          customSrc: validPng,
          customAspect: 1.5,
        },
      })
    ).toBe(true);

    // SVG customSrc rejected
    expect(
      isValidEditorPatch({
        type: 'sticker-add',
        sticker: {
          id: 'c-svg',
          stickerId: 'custom',
          x: 0.5,
          y: 0.5,
          scale: 1,
          rotation: 0,
          customSrc: 'data:image/svg+xml;base64,PHN2Zy8+',
        },
      })
    ).toBe(false);

    // Oversized (>160,000 chars) customSrc rejected
    expect(
      isValidEditorPatch({
        type: 'sticker-add',
        sticker: {
          id: 'c-big',
          stickerId: 'custom',
          x: 0.5,
          y: 0.5,
          scale: 1,
          rotation: 0,
          customSrc: `data:image/png;base64,${'A'.repeat(160_000)}`,
        },
      })
    ).toBe(false);

    // Out-of-bounds customAspect rejected
    expect(
      isValidEditorPatch({
        type: 'sticker-add',
        sticker: {
          id: 'c-aspect',
          stickerId: 'custom',
          x: 0.5,
          y: 0.5,
          scale: 1,
          rotation: 0,
          customSrc: validWebp,
          customAspect: 8,
        },
      })
    ).toBe(false);

    // Add 20 custom stickers -> all succeed
    for (let i = 0; i < 20; i++) {
      const res = rm.applyPatch(room.code, {
        type: 'sticker-add',
        sticker: {
          id: `custom-${i}`,
          stickerId: 'custom',
          x: 0.5,
          y: 0.5,
          scale: 1,
          rotation: 0,
          customSrc: validWebp,
          customAspect: 1,
        },
      });
      expect(res).not.toBeNull();
    }
    expect(rm.getRoom(room.code)?.editor.stickers).toHaveLength(20);

    // 21st custom sticker rejected in applyPatch
    const twentyFirst = rm.applyPatch(room.code, {
      type: 'sticker-add',
      sticker: {
        id: 'custom-20',
        stickerId: 'custom',
        x: 0.5,
        y: 0.5,
        scale: 1,
        rotation: 0,
        customSrc: validPng,
        customAspect: 1,
      },
    });
    expect(twentyFirst).toBeNull();
    expect(rm.getRoom(room.code)?.editor.stickers).toHaveLength(20);

    // Non-custom built-in sticker still allowed
    const builtin = rm.applyPatch(room.code, {
      type: 'sticker-add',
      sticker: {
        id: 'builtin-1',
        stickerId: 'heart',
        x: 0.3,
        y: 0.3,
        scale: 1,
        rotation: 0,
      },
    });
    expect(builtin?.editor.stickers).toHaveLength(21);

    // replace-state with 21 custom stickers rejected by isValidEditorPatch
    const tooManyCustom = Array.from({ length: 21 }, (_, idx) => ({
      id: `rs-${idx}`,
      stickerId: 'custom',
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotation: 0,
      customSrc: validPng,
    }));
    expect(
      isValidEditorPatch({
        type: 'replace-state',
        state: {
          layout: 'strip-1x4',
          filter: 'original',
          frameTheme: 'ivory-classic',
          grain: false,
          stickers: tooManyCustom,
          doodles: [],
          title: 'KOMA STUDIO',
          showDate: true,
          dateText: '2026.12.26',
          captionFont: 'serif',
        },
      })
    ).toBe(false);

    // Enforces total sticker cap (100) and doodle cap (200) on incremental adds
    const capRoom = rm.createRoom('cap-host', 'Cap');
    for (let i = 0; i < 100; i++) {
      expect(
        rm.applyPatch(capRoom.code, {
          type: 'sticker-add',
          sticker: {
            id: `s-${i}`,
            stickerId: 'heart',
            x: 0.5,
            y: 0.5,
            scale: 1,
            rotation: 0,
          },
        })
      ).not.toBeNull();
    }
    expect(
      rm.applyPatch(capRoom.code, {
        type: 'sticker-add',
        sticker: {
          id: 's-100',
          stickerId: 'heart',
          x: 0.5,
          y: 0.5,
          scale: 1,
          rotation: 0,
        },
      })
    ).toBeNull();

    for (let i = 0; i < 200; i++) {
      expect(
        rm.applyPatch(capRoom.code, {
          type: 'doodle-add',
          stroke: {
            id: `d-${i}`,
            color: '#161311',
            size: 6,
            mode: 'ink',
            points: [{ x: 0.2, y: 0.2 }],
          },
        })
      ).not.toBeNull();
    }
    expect(
      rm.applyPatch(capRoom.code, {
        type: 'doodle-add',
        stroke: {
          id: 'd-200',
          color: '#161311',
          size: 6,
          mode: 'ink',
          points: [{ x: 0.2, y: 0.2 }],
        },
      })
    ).toBeNull();

    // Expanding from 1-shot magazine-cover to 4-shot strip-1x4 auto-fills remaining shots in editing
    const expRoom = rm.createRoom('eh', 'E', {
      layout: 'magazine-cover',
      captureMode: '6-pick-4',
    });
    rm.joinRoom(expRoom.code, 'eg', 'G');
    rm.setReady(expRoom.code, 'eh', true);
    rm.setReady(expRoom.code, 'eg', true);
    for (let i = 0; i < 6; i++) {
      rm.submitFrame({
        code: expRoom.code,
        participantId: 'eh',
        shotIndex: i,
        dataUrl: `data:image/jpeg;base64,L${i}`,
      });
      rm.submitFrame({
        code: expRoom.code,
        participantId: 'eg',
        shotIndex: i,
        dataUrl: `data:image/jpeg;base64,R${i}`,
      });
    }
    rm.toggleSelection(expRoom.code, 2);
    rm.confirmSelection(expRoom.code);
    const expanded = rm.applyPatch(expRoom.code, {
      type: 'set-layout',
      layout: 'strip-1x4',
    });
    expect(expanded?.selectedIndices).toEqual([2, 0, 1, 3]);
  });

  it('disarms lobby ready flags when a partner swaps seats or changes shoot settings', () => {
    const rm = new RoomManager();
    const room = rm.createRoom('host', 'Host');
    rm.joinRoom(room.code, 'guest', 'Guest');

    rm.setReady(room.code, 'host', true);
    expect(rm.getRoom(room.code)?.participants[0].ready).toBe(true);

    // Changing layout disarms ready so partner must reconfirm
    rm.updateSettings(room.code, { layout: 'polaroid-1x1' });
    expect(rm.getRoom(room.code)?.participants.every((p) => !p.ready)).toBe(true);

    // Non-shoot setting (posePrompts) keeps ready armed
    rm.setReady(room.code, 'host', true);
    rm.updateSettings(room.code, { posePrompts: false });
    expect(rm.getRoom(room.code)?.participants[0].ready).toBe(true);

    // Swapping seats in lobby also disarms ready
    rm.swapSeats(room.code);
    expect(rm.getRoom(room.code)?.participants.every((p) => !p.ready)).toBe(true);
  });

  it('rejects non-hex CSS values in customFrameColor and doodle color across validator and reducer', () => {
    const evilUrl = 'url(https://evil.test/x)';
    expect(
      isValidEditorPatch({
        type: 'set-frame',
        frameTheme: 'ivory-classic',
        customFrameColor: evilUrl,
      })
    ).toBe(false);
    expect(
      isValidEditorPatch({
        type: 'set-frame',
        frameTheme: 'ivory-classic',
        customFrameColor: '#141210',
      })
    ).toBe(true);
    expect(
      isValidEditorPatch({
        type: 'replace-state',
        state: createDefaultEditorState({ customFrameColor: evilUrl }),
      })
    ).toBe(false);
    expect(
      isValidEditorPatch({
        type: 'doodle-add',
        stroke: {
          id: 'd-evil',
          color: evilUrl,
          size: 8,
          mode: 'ink',
          points: [{ x: 0.5, y: 0.5 }],
        },
      })
    ).toBe(false);

    const reduced = applyEditorPatch(createDefaultEditorState(), {
      type: 'set-frame',
      frameTheme: 'ivory-classic',
      customFrameColor: evilUrl,
    });
    expect(reduced.customFrameColor).toBeUndefined();
  });

  it('keeps disconnected rooms for 15 minutes, supports safe preferredCode reuse, and round-trips disk snapshots', async () => {
    const clock = createClock(2_000_000);
    const rm = new RoomManager({ now: clock.now });

    // preferredCode creates exact code when free, refuses to overwrite active room, ignores invalid codes
    const reopened = rm.createRoom(
      'host-1',
      'Mina',
      { style: 'velvet', layout: 'strip-1x3' },
      'Seoul',
      'msf4l'
    );
    expect(reopened.code).toBe('MSF4L');

    const collision = rm.createRoom('host-2', 'Joon', undefined, undefined, 'MSF4L');
    expect(collision.code).not.toBe('MSF4L');
    expect(rm.getRoom('MSF4L')?.participants[0].id).toBe('host-1');

    const badPreferred = rm.createRoom('host-3', 'A', undefined, undefined, '01IO!');
    expect(isValidRoomCode(badPreferred.code)).toBe(true);

    // 15-minute default disconnect grace
    expect(DEFAULT_DISCONNECTED_GRACE_MS).toBe(15 * 60 * 1000);
    rm.setConnected('MSF4L', 'host-1', false);
    clock.advance(10 * 60 * 1000);
    expect(rm.cleanupDisconnectedRooms()).not.toContain('MSF4L');

    // Default snapshot filename must never match shareStore's share ID regex
    const defaultStem = path.basename(getRoomsSnapshotPath(), '.json');
    expect(isValidShareId(defaultStem)).toBe(false);

    // Persist lightweight snapshot to temp disk and restore into a fresh RoomManager
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'koma-rooms-test-'));
    const snapPath = path.join(tmpDir, 'rooms-snapshot.json');
    try {
      const saver = createRoomSnapshotSaver(rm, { filePath: snapPath, debounceMs: 10 });
      await saver.flush();

      const restored = new RoomManager({ now: clock.now });
      const count = await loadRoomSnapshots(restored, snapPath);
      expect(count).toBe(3);
      const r = restored.getRoom('MSF4L');
      expect(r?.settings.style).toBe('velvet');
      expect(r?.settings.layout).toBe('strip-1x3');
      expect(r?.participants[0]).toMatchObject({
        id: 'host-1',
        name: 'Mina',
        city: 'Seoul',
        connected: false,
        ready: false,
      });

      // After 15m total disconnect elapsed, disconnected sweep cleans up MSF4L
      clock.advance(5 * 60 * 1000 + 1);
      expect(rm.cleanupDisconnectedRooms()).toContain('MSF4L');

      // Missing/corrupt snapshot file is ignored safely
      await fs.writeFile(snapPath, '{not-json', 'utf8');
      expect(await loadRoomSnapshots(new RoomManager({ now: clock.now }), snapPath)).toBe(0);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects swapSeats and updateSettings outside lobby so mid-shoot pairing stays intact', () => {
    const rm = new RoomManager();
    const room = rm.createRoom('h', 'Host', {
      layout: 'polaroid-1x1',
      captureMode: 'direct',
    });
    rm.joinRoom(room.code, 'g', 'Guest');
    rm.setReady(room.code, 'h', true);
    rm.setReady(room.code, 'g', true);
    expect(rm.getRoom(room.code)?.phase).toBe('shooting');

    // Mid-shoot seat swap and settings changes must be ignored
    expect(rm.swapSeats(room.code)).toBeNull();
    expect(rm.updateSettings(room.code, { layout: 'strip-1x4' })).toBeNull();
    expect(rm.getRoom(room.code)?.participants.find((p) => p.id === 'h')?.seat).toBe(0);
    expect(rm.getRoom(room.code)?.settings.layout).toBe('polaroid-1x1');
  });
});
