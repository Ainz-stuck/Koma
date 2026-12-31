'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  buildIceServers,
  buildLiveRemoteStream,
  hasLiveVideoTrack,
  hasUnsentLocalTrack,
  isPolitePeer,
  syncPeerTracks,
  type PeerTrackRefs,
  type RemoteVideoStatus,
} from '@/lib/webrtc';
import {
  applyEditorPatch,
  type BoothSettings,
  type ChatMessage,
  type CountdownPlan,
  type EditorPatch,
  type EditorState,
  type Participant,
  type PartnerCursor,
  type ReactionEvent,
  type RoomPhase,
  type RoomState,
} from '@/types/booth';

export type { CountdownPlan, RemoteVideoStatus };

export interface UseDuoRoomReturn {
  connected: boolean;
  error: string | null;
  room: RoomState | null;
  participantId: string | null;
  me: Participant | null;
  partner: Participant | null;
  clockOffsetMs: number;
  remoteStream: MediaStream | null;
  remoteVideoStatus: RemoteVideoStatus;
  retryPartnerVideo: () => void;
  micEnabled: boolean;
  toggleMic: () => void;
  countdownPlan: CountdownPlan | null;
  partnerCursor: PartnerCursor | null;
  reactions: ReactionEvent[];
  messages: ChatMessage[];
  createRoom: (
    name?: string,
    settings?: Partial<BoothSettings>,
    city?: string,
    preferredCode?: string
  ) => Promise<RoomState | null>;
  joinRoom: (
    code: string,
    name?: string,
    city?: string
  ) => Promise<RoomState | null>;
  updateProfile: (profile: {
    name?: string;
    city?: string;
    mirrored?: boolean;
  }) => void;
  updateSettings: (settings: Partial<BoothSettings>) => void;
  swapSeats: () => void;
  setReady: (ready: boolean) => void;
  setPhase: (phase: RoomPhase) => void;
  submitFrame: (
    shotIndex: number,
    dataUrl: string,
    liveFrames?: string[]
  ) => Promise<boolean>;
  toggleSelection: (shotIndex: number) => void;
  confirmSelection: () => void;
  sendEditorPatch: (patch: EditorPatch) => void;
  sendCursor: (cursor: { x: number; y: number; active: boolean }) => void;
  sendReaction: (emoji: string, x?: number) => void;
  sendChat: (text: string) => void;
  attachLocalStream: (stream: MediaStream | null) => void;
}

const PARTICIPANT_STORAGE_PREFIX = 'koma:participant:';
const HOST_ROOM_STORAGE_PREFIX = 'koma:host-room:';
const HOST_ROOM_TTL_MS = 30 * 60 * 1000;
const MAX_REACTIONS = 24;
const MAX_MESSAGES = 100;

interface StoredHostRoom {
  participantId: string;
  settings?: Partial<BoothSettings>;
  createdAt: number;
}

function readStoredParticipantId(code: string): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    return (
      window.sessionStorage.getItem(
        `${PARTICIPANT_STORAGE_PREFIX}${code.trim().toUpperCase()}`
      ) ?? undefined
    );
  } catch {
    return undefined;
  }
}

function writeStoredParticipantId(code: string, participantId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      `${PARTICIPANT_STORAGE_PREFIX}${code.trim().toUpperCase()}`,
      participantId
    );
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function readStoredHostRoom(code: string): StoredHostRoom | null {
  if (typeof window === 'undefined') return null;
  const key = `${HOST_ROOM_STORAGE_PREFIX}${code.trim().toUpperCase()}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredHostRoom> | null;
    if (
      !parsed ||
      typeof parsed.participantId !== 'string' ||
      parsed.participantId.trim().length === 0 ||
      typeof parsed.createdAt !== 'number' ||
      Date.now() - parsed.createdAt > HOST_ROOM_TTL_MS
    ) {
      window.localStorage.removeItem(key);
      return null;
    }
    return {
      participantId: parsed.participantId,
      settings: parsed.settings,
      createdAt: parsed.createdAt,
    };
  } catch {
    return null;
  }
}

function writeStoredHostRoom(code: string, record: StoredHostRoom): void {
  if (typeof window === 'undefined') return;
  const normalized = code.trim().toUpperCase();
  const key = `${HOST_ROOM_STORAGE_PREFIX}${normalized}`;
  try {
    // Prune expired host recovery tokens so localStorage stays lean.
    const now = Date.now();
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(HOST_ROOM_STORAGE_PREFIX) || k === key) continue;
      try {
        const parsed = JSON.parse(
          window.localStorage.getItem(k) ?? ''
        ) as Partial<StoredHostRoom> | null;
        if (
          !parsed ||
          typeof parsed.createdAt !== 'number' ||
          now - parsed.createdAt > HOST_ROOM_TTL_MS
        ) {
          window.localStorage.removeItem(k);
        }
      } catch {
        window.localStorage.removeItem(k);
      }
    }
    window.localStorage.setItem(key, JSON.stringify(record));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function updateStoredHostRoomSettings(
  code: string,
  partial: Partial<BoothSettings>
): void {
  const existing = readStoredHostRoom(code);
  if (!existing) return;
  writeStoredHostRoom(code, {
    ...existing,
    settings: { ...existing.settings, ...partial },
    createdAt: Date.now(),
  });
}

function waitForSocketConnect(socket: Socket, timeoutMs = 8000): Promise<boolean> {
  if (socket.connected) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      socket.off('connect', onConnect);
      resolve(false);
    }, timeoutMs);
    const onConnect = () => {
      window.clearTimeout(timer);
      resolve(true);
    };
    socket.once('connect', onConnect);
    if (!socket.active) {
      socket.connect();
    }
  });
}

export function useDuoRoom(): UseDuoRoomReturn {
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [participantId, setParticipantId] = useState<string | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [iceFailed, setIceFailed] = useState(false);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [micEnabled, setMicEnabled] = useState(false);
  const [countdownPlan, setCountdownPlan] = useState<CountdownPlan | null>(null);
  const [partnerCursor, setPartnerCursor] = useState<PartnerCursor | null>(null);
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const socketRef = useRef<Socket | null>(null);
  const roomRef = useRef<RoomState | null>(null);
  const participantIdRef = useRef<string | null>(null);
  const activeCodeRef = useRef<string | null>(null);
  const activeNameRef = useRef<string | undefined>(undefined);
  const activeCityRef = useRef<string | undefined>(undefined);
  const requestSeqRef = useRef(0);

  // WebRTC state refs (deterministic polite-peer pattern keyed by participantId)
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pcGenerationRef = useRef(0);
  const trackRefs = useRef<PeerTrackRefs>({ videoSender: null, audioSender: null });
  const remoteTracksRef = useRef<Map<string, MediaStreamTrack>>(new Map());
  const remoteTrackCleanupsRef = useRef<Array<() => void>>([]);
  const localStreamRef = useRef<MediaStream | null>(null);
  const extraMicTrackRef = useRef<MediaStreamTrack | null>(null);
  const unmountedRef = useRef(false);
  const micEnabledRef = useRef(false);
  const makingOfferRef = useRef(false);
  const ignoreOfferRef = useRef(false);
  const pendingNegotiationRef = useRef(false);
  const autoIceRestartedRef = useRef(false);
  const lastAutoRestartAtRef = useRef(0);
  const signalQueueRef = useRef<Promise<void>>(Promise.resolve());
  const disconnectTimerRef = useRef<number | null>(null);
  const negotiationFallbackTimerRef = useRef<number | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const reactionTimersRef = useRef<Set<number>>(new Set());

  const me = useMemo(
    () => room?.participants.find((p) => p.id === participantId) ?? null,
    [room, participantId]
  );

  const partner = useMemo(
    () => room?.participants.find((p) => p.id !== participantId) ?? null,
    [room, participantId]
  );

  useEffect(() => {
    roomRef.current = room;
    if (room && room.phase !== 'shooting') {
      setCountdownPlan(null);
    }
  }, [room]);

  useEffect(() => {
    participantIdRef.current = participantId;
  }, [participantId]);

  const applyCountdownPlan = useCallback((plan: CountdownPlan) => {
    setCountdownPlan((prev) =>
      prev && prev.startedAt === plan.startedAt && prev.totalShots === plan.totalShots
        ? prev
        : plan
    );
  }, []);

  // ─── CLOCK OFFSET SYNC (3 SAMPLES, LOWEST-RTT WINNER) ───────────────────────

  const syncClock = useCallback(async (socket: Socket) => {
    const samples: Array<{ rtt: number; offset: number }> = [];
    for (let i = 0; i < 3; i++) {
      if (!socket.connected) break;
      const t0 = Date.now();
      const res = await new Promise<{
        clientTime?: number;
        serverTime?: number;
      } | null>((resolve) => {
        const timer = window.setTimeout(() => resolve(null), 2500);
        socket.emit('clock:ping', { clientTime: t0 }, (ack: Record<string, unknown>) => {
          window.clearTimeout(timer);
          resolve(ack as { clientTime?: number; serverTime?: number });
        });
      });
      const t1 = Date.now();
      if (res && typeof res.serverTime === 'number') {
        const rtt = Math.max(0, t1 - t0);
        const offset = Math.round(res.serverTime - (t0 + rtt / 2));
        samples.push({ rtt, offset });
      }
    }

    if (samples.length > 0) {
      samples.sort((a, b) => a.rtt - b.rtt);
      setClockOffsetMs(samples[0].offset);
    }
  }, []);

  // ─── WEBRTC PEER CONNECTION LIFECYCLE ───────────────────────────────────────

  const peerPartnerIdRef = useRef<string | null>(null);

  const syncRoomIdentityRefs = useCallback(
    (nextRoom: RoomState, myId: string | null) => {
      roomRef.current = nextRoom;
      if (myId) {
        participantIdRef.current = myId;
        const nextPartner = nextRoom.participants.find((p) => p.id !== myId);
        if (nextPartner?.connected) {
          peerPartnerIdRef.current = nextPartner.id;
        }
      }
    },
    []
  );

  const clearWebRtcTimers = useCallback(() => {
    if (disconnectTimerRef.current !== null) {
      window.clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }
    if (negotiationFallbackTimerRef.current !== null) {
      window.clearTimeout(negotiationFallbackTimerRef.current);
      negotiationFallbackTimerRef.current = null;
    }
  }, []);

  const clearRemoteTrackListeners = useCallback(() => {
    for (const cleanup of remoteTrackCleanupsRef.current) {
      cleanup();
    }
    remoteTrackCleanupsRef.current = [];
    remoteTracksRef.current.clear();
  }, []);

  const closePeerConnection = useCallback(() => {
    pcGenerationRef.current += 1;
    clearWebRtcTimers();
    clearRemoteTrackListeners();
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onnegotiationneeded = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // Ignore teardown errors
      }
      pcRef.current = null;
    }
    peerPartnerIdRef.current = null;
    trackRefs.current = { videoSender: null, audioSender: null };
    pendingIceRef.current = [];
    makingOfferRef.current = false;
    ignoreOfferRef.current = false;
    pendingNegotiationRef.current = false;
    autoIceRestartedRef.current = false;
    lastAutoRestartAtRef.current = 0;
    signalQueueRef.current = Promise.resolve();
    setRemoteStream(null);
    setIceFailed(false);
  }, [clearRemoteTrackListeners, clearWebRtcTimers]);

  const resetRoomTransientState = useCallback(() => {
    for (const timer of reactionTimersRef.current) {
      window.clearTimeout(timer);
    }
    reactionTimersRef.current.clear();
    closePeerConnection();
    activeCodeRef.current = null;
    participantIdRef.current = null;
    setParticipantId(null);
    setRoom(null);
    setError(null);
    setMessages([]);
    setReactions([]);
    setPartnerCursor(null);
    setCountdownPlan(null);
  }, [closePeerConnection]);

  const enqueuePcTask = useCallback((gen: number, task: () => Promise<void>) => {
    signalQueueRef.current = signalQueueRef.current
      .then(async () => {
        if (unmountedRef.current || pcGenerationRef.current !== gen) return;
        await task();
      })
      .catch(() => {
        // Keep WebRTC queue alive across transient signaling races
      });
  }, []);

  const sendOfferNow = useCallback(
    async (
      pc: RTCPeerConnection,
      gen: number,
      options?: { iceRestart?: boolean; offerToReceive?: boolean }
    ) => {
      if (
        unmountedRef.current ||
        pcGenerationRef.current !== gen ||
        pcRef.current !== pc ||
        pc.signalingState === 'closed' ||
        !socketRef.current ||
        !activeCodeRef.current
      ) {
        return;
      }
      if (pc.signalingState !== 'stable' || makingOfferRef.current) {
        pendingNegotiationRef.current = true;
        return;
      }

      pendingNegotiationRef.current = false;
      makingOfferRef.current = true;
      try {
        if (options?.iceRestart || options?.offerToReceive) {
          const offer = await pc.createOffer({
            ...(options.iceRestart ? { iceRestart: true } : {}),
            ...(options.offerToReceive
              ? { offerToReceiveVideo: true, offerToReceiveAudio: true }
              : {}),
          });
          if (
            pcGenerationRef.current !== gen ||
            pcRef.current !== pc ||
            pc.signalingState !== 'stable'
          ) {
            return;
          }
          await pc.setLocalDescription(offer);
        } else {
          await pc.setLocalDescription();
        }
        if (
          pcGenerationRef.current === gen &&
          pc.localDescription &&
          socketRef.current &&
          activeCodeRef.current
        ) {
          socketRef.current.emit('webrtc:signal', {
            code: activeCodeRef.current,
            type: 'offer',
            data: pc.localDescription.toJSON(),
          });
        }
      } catch {
        // Glare or transient state mismatch; retried on next stable transition
      } finally {
        makingOfferRef.current = false;
      }
    },
    []
  );

  const syncTracksToPeer = useCallback(
    (pc: RTCPeerConnection, stream: MediaStream | null) => {
      const { needsNegotiation } = syncPeerTracks(
        pc,
        stream,
        trackRefs.current,
        extraMicTrackRef.current,
        micEnabledRef.current
      );
      if (!needsNegotiation) return;

      if (pc.signalingState !== 'stable' || makingOfferRef.current) {
        pendingNegotiationRef.current = true;
        return;
      }

      // Browser normally fires onnegotiationneeded right away; keep a 60ms fallback
      // in case upgrading recvonly -> sendrecv does not emit on a given WebKit/Chromium build.
      const gen = pcGenerationRef.current;
      if (negotiationFallbackTimerRef.current !== null) {
        window.clearTimeout(negotiationFallbackTimerRef.current);
      }
      negotiationFallbackTimerRef.current = window.setTimeout(() => {
        negotiationFallbackTimerRef.current = null;
        if (
          pcGenerationRef.current !== gen ||
          pcRef.current !== pc ||
          pc.signalingState !== 'stable' ||
          makingOfferRef.current ||
          !hasUnsentLocalTrack(pc)
        ) {
          return;
        }
        enqueuePcTask(gen, () => sendOfferNow(pc, gen));
      }, 60);
    },
    [enqueuePcTask, sendOfferNow]
  );

  const ensurePeerConnection = useCallback((): RTCPeerConnection | null => {
    if (typeof RTCPeerConnection === 'undefined') return null;
    if (pcRef.current && pcRef.current.signalingState !== 'closed') {
      return pcRef.current;
    }

    clearWebRtcTimers();
    clearRemoteTrackListeners();
    const gen = ++pcGenerationRef.current;
    const pc = new RTCPeerConnection({ iceServers: buildIceServers() });
    pcRef.current = pc;
    trackRefs.current = { videoSender: null, audioSender: null };
    pendingIceRef.current = [];
    makingOfferRef.current = false;
    ignoreOfferRef.current = false;
    pendingNegotiationRef.current = false;
    autoIceRestartedRef.current = false;
    lastAutoRestartAtRef.current = 0;
    signalQueueRef.current = Promise.resolve();
    setIceFailed(false);

    const publishRemoteTracks = () => {
      if (pcGenerationRef.current !== gen) return;
      setRemoteStream(buildLiveRemoteStream(remoteTracksRef.current.values()));
    };

    pc.onicecandidate = (ev) => {
      if (
        pcGenerationRef.current !== gen ||
        !ev.candidate ||
        !socketRef.current ||
        !activeCodeRef.current
      ) {
        return;
      }
      socketRef.current.emit('webrtc:signal', {
        code: activeCodeRef.current,
        type: 'ice',
        data: ev.candidate.toJSON(),
      });
    };

    pc.ontrack = (ev) => {
      if (pcGenerationRef.current !== gen) return;
      const incomingTracks = [
        ...(ev.streams[0]?.getTracks() ?? []),
        ev.track,
      ];
      for (const track of incomingTracks) {
        if (track.readyState === 'ended') {
          remoteTracksRef.current.delete(track.id);
          continue;
        }
        if (!remoteTracksRef.current.has(track.id)) {
          remoteTracksRef.current.set(track.id, track);
          const onEnded = () => {
            if (pcGenerationRef.current !== gen) return;
            remoteTracksRef.current.delete(track.id);
            publishRemoteTracks();
          };
          track.addEventListener('ended', onEnded);
          remoteTrackCleanupsRef.current.push(() => {
            track.removeEventListener('ended', onEnded);
          });
        }
      }
      publishRemoteTracks();
    };

    pc.onnegotiationneeded = () => {
      if (pcGenerationRef.current !== gen) return;
      if (pc.signalingState !== 'stable' || makingOfferRef.current) {
        pendingNegotiationRef.current = true;
        return;
      }
      enqueuePcTask(gen, () => sendOfferNow(pc, gen));
    };

    const handleConnectionHealth = () => {
      if (pcGenerationRef.current !== gen) return;
      const conn = pc.connectionState;
      const ice = pc.iceConnectionState;

      if (conn === 'connected' || ice === 'connected' || ice === 'completed') {
        if (disconnectTimerRef.current !== null) {
          window.clearTimeout(disconnectTimerRef.current);
          disconnectTimerRef.current = null;
        }
        autoIceRestartedRef.current = false;
        lastAutoRestartAtRef.current = 0;
        setIceFailed(false);
        return;
      }

      if (conn === 'closed') {
        setRemoteStream(null);
        return;
      }

      if (conn === 'failed' || ice === 'failed') {
        if (disconnectTimerRef.current !== null) {
          window.clearTimeout(disconnectTimerRef.current);
          disconnectTimerRef.current = null;
        }
        if (!autoIceRestartedRef.current) {
          autoIceRestartedRef.current = true;
          lastAutoRestartAtRef.current = Date.now();
          enqueuePcTask(gen, () => sendOfferNow(pc, gen, { iceRestart: true }));
        } else if (Date.now() - lastAutoRestartAtRef.current >= 3000) {
          // Ignore paired iceConnectionState + connectionState 'failed' events from the same failure
          setIceFailed(true);
        }
        return;
      }

      if (conn === 'disconnected' || ice === 'disconnected') {
        if (disconnectTimerRef.current === null) {
          disconnectTimerRef.current = window.setTimeout(() => {
            disconnectTimerRef.current = null;
            if (pcGenerationRef.current !== gen) return;
            if (
              pc.connectionState !== 'disconnected' &&
              pc.iceConnectionState !== 'disconnected'
            ) {
              return;
            }
            if (!autoIceRestartedRef.current) {
              autoIceRestartedRef.current = true;
              lastAutoRestartAtRef.current = Date.now();
              enqueuePcTask(gen, () =>
                sendOfferNow(pc, gen, { iceRestart: true })
              );
            } else {
              setIceFailed(true);
            }
          }, 6000);
        }
      }
    };

    pc.onconnectionstatechange = handleConnectionHealth;
    pc.oniceconnectionstatechange = handleConnectionHealth;

    syncTracksToPeer(pc, localStreamRef.current);
    return pc;
  }, [
    clearRemoteTrackListeners,
    clearWebRtcTimers,
    enqueuePcTask,
    sendOfferNow,
    syncTracksToPeer,
  ]);

  // Open or close RTCPeerConnection as partner connects/disconnects
  const partnerId = partner?.id ?? null;
  const partnerConnected = Boolean(partner?.connected);

  useEffect(() => {
    if (!connected || !partnerId || !partnerConnected) {
      closePeerConnection();
      setPartnerCursor(null);
      return;
    }

    if (peerPartnerIdRef.current && peerPartnerIdRef.current !== partnerId) {
      closePeerConnection();
      setPartnerCursor(null);
    }
    peerPartnerIdRef.current = partnerId;

    const pc = ensurePeerConnection();
    if (!pc) return;

    // Impolite peer initiates an offer even when local camera isn't attached yet
    if (
      !isPolitePeer(participantIdRef.current, partnerId) &&
      !localStreamRef.current &&
      pc.signalingState === 'stable'
    ) {
      const gen = pcGenerationRef.current;
      enqueuePcTask(gen, () =>
        sendOfferNow(pc, gen, { offerToReceive: true })
      );
    }
  }, [
    connected,
    partnerId,
    partnerConnected,
    sessionEpoch,
    ensurePeerConnection,
    closePeerConnection,
    enqueuePcTask,
    sendOfferNow,
  ]);

  const retryPartnerVideo = useCallback(() => {
    const activePartnerId =
      peerPartnerIdRef.current ?? (partner?.connected ? partner.id : null);
    if (!activePartnerId || !partner?.connected) return;

    setIceFailed(false);
    autoIceRestartedRef.current = false;
    lastAutoRestartAtRef.current = 0;

    const rebuildPeerConnection = () => {
      closePeerConnection();
      peerPartnerIdRef.current = activePartnerId;
      const freshPc = ensurePeerConnection();
      if (!freshPc) return;
      if (!localStreamRef.current) {
        const freshGen = pcGenerationRef.current;
        enqueuePcTask(freshGen, () =>
          sendOfferNow(freshPc, freshGen, { offerToReceive: true })
        );
      }
    };

    // WebRTC supports ICE restart directly on a 'failed' RTCPeerConnection,
    // preserving SDP m-line order with the remote peer.
    const existing = pcRef.current;
    if (existing && existing.signalingState !== 'closed') {
      const gen = pcGenerationRef.current;
      enqueuePcTask(gen, async () => {
        if (pcRef.current !== existing || existing.signalingState === 'closed') {
          return;
        }
        // Unstick a wedged half-open offer (e.g. lost answer) before starting ICE restart
        if (existing.signalingState !== 'stable') {
          try {
            await existing.setLocalDescription({ type: 'rollback' });
          } catch {
            rebuildPeerConnection();
            return;
          }
          const currentPc = pcRef.current;
          if (pcGenerationRef.current !== gen || currentPc !== existing) {
            return;
          }
          if (currentPc.signalingState !== 'stable') {
            rebuildPeerConnection();
            return;
          }
        }
        await sendOfferNow(existing, gen, {
          iceRestart: true,
          offerToReceive: !localStreamRef.current,
        });
      });
      return;
    }

    rebuildPeerConnection();
  }, [
    closePeerConnection,
    enqueuePcTask,
    ensurePeerConnection,
    partner?.connected,
    partner?.id,
    sendOfferNow,
  ]);

  // ─── SOCKET.IO CONNECTION & LISTENERS ───────────────────────────────────────

  const reopenHostRoom = useCallback(
    (
      socket: Socket,
      preferredCode: string,
      hostRecord: StoredHostRoom,
      name: string | undefined,
      city: string | undefined,
      isStillCurrent: () => boolean
    ): Promise<RoomState | null> =>
      new Promise((resolve) => {
        socket.emit(
          'room:create',
          {
            participantId: hostRecord.participantId,
            name,
            city,
            settings: hostRecord.settings,
            preferredCode,
          },
          (reopened: {
            ok?: boolean;
            room?: RoomState;
            participantId?: string;
          }) => {
            if (!isStillCurrent()) {
              resolve(null);
              return;
            }
            if (reopened?.ok && reopened.room && reopened.participantId) {
              activeCodeRef.current = reopened.room.code;
              syncRoomIdentityRefs(reopened.room, reopened.participantId);
              writeStoredParticipantId(reopened.room.code, reopened.participantId);
              writeStoredHostRoom(reopened.room.code, {
                participantId: reopened.participantId,
                settings: reopened.room.settings,
                createdAt: Date.now(),
              });
              if (
                reopened.room.code !== preferredCode &&
                typeof window !== 'undefined'
              ) {
                window.history.replaceState(
                  null,
                  '',
                  `/room/${reopened.room.code}`
                );
              }
              setParticipantId(reopened.participantId);
              setRoom(reopened.room);
              setError(null);
              void syncClock(socket);
              resolve(reopened.room);
              return;
            }
            resolve(null);
          }
        );
      }),
    [syncClock, syncRoomIdentityRefs]
  );

  useEffect(() => {
    unmountedRef.current = false;
    const socket = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });
    socketRef.current = socket;

    const onConnect = () => {
      setConnected(true);
      setError(null);
      void syncClock(socket);

      // Rejoin automatically after transient socket reconnect
      const rejoinCode = activeCodeRef.current;
      if (rejoinCode) {
        const hostRecord = readStoredHostRoom(rejoinCode);
        const storedId =
          participantIdRef.current ??
          readStoredParticipantId(rejoinCode) ??
          hostRecord?.participantId;
        socket.emit(
          'room:join',
          {
            code: rejoinCode,
            participantId: storedId,
            name: activeNameRef.current,
            city: activeCityRef.current,
          },
          (ack: {
            ok?: boolean;
            room?: RoomState;
            participantId?: string;
            countdown?: CountdownPlan;
            error?: string;
          }) => {
            if (
              socketRef.current !== socket ||
              activeCodeRef.current !== rejoinCode
            ) {
              return;
            }
            if (ack?.ok && ack.room && ack.participantId) {
              syncRoomIdentityRefs(ack.room, ack.participantId);
              writeStoredParticipantId(ack.room.code, ack.participantId);
              setParticipantId(ack.participantId);
              setRoom(ack.room);
              setSessionEpoch((n) => n + 1);
              if (ack.countdown) {
                applyCountdownPlan(ack.countdown);
              }
              setError(null);
              return;
            }
            // If this browser originally hosted the room, silently reopen the same code.
            if (ack?.error === 'NOT_FOUND' && hostRecord) {
              void reopenHostRoom(
                socket,
                rejoinCode,
                hostRecord,
                activeNameRef.current,
                activeCityRef.current,
                () =>
                  socketRef.current === socket &&
                  activeCodeRef.current === rejoinCode
              ).then((recovered) => {
                if (
                  recovered ||
                  socketRef.current !== socket ||
                  activeCodeRef.current !== rejoinCode
                ) {
                  return;
                }
                resetRoomTransientState();
                setError(
                  'This Duo room expired or the studio restarted. Start a new room to continue.'
                );
              });
              return;
            }
            resetRoomTransientState();
            setError(
              'This Duo room expired or the studio restarted. Start a new room to continue.'
            );
          }
        );
      }
    };

    const onDisconnect = () => {
      setConnected(false);
      // Server immediately marks us disconnected so partner tears down their PC;
      // close ours too so both sides rebuild cleanly on socket reconnect.
      closePeerConnection();
    };

    const onRoomState = (nextRoom: RoomState) => {
      syncRoomIdentityRefs(nextRoom, participantIdRef.current);
      setRoom(nextRoom);
    };

    const onCountdownStart = (plan: CountdownPlan) => {
      applyCountdownPlan(plan);
    };

    const onRoomSelection = (payload: {
      code: string;
      selectedIndices: number[];
      phase: RoomPhase;
    }) => {
      setRoom((prev) =>
        prev && prev.code === payload.code
          ? {
              ...prev,
              selectedIndices: payload.selectedIndices,
              phase: payload.phase,
            }
          : prev
      );
    };

    const onShotReady = (payload: {
      code: string;
      shot: RoomState['shots'][number];
      allShotsComplete: boolean;
    }) => {
      setRoom((prev) => {
        if (!prev || prev.code !== payload.code) return prev;
        const exists = prev.shots.some((s) => s.index === payload.shot.index);
        if (exists) return prev;
        const shots = [...prev.shots, payload.shot].sort(
          (a, b) => a.index - b.index
        );
        return { ...prev, shots };
      });
    };

    const onEditorPatched = (payload: {
      code: string;
      patch: EditorPatch;
      senderId: string;
      editor?: EditorState;
      selectedIndices?: number[];
    }) => {
      setRoom((prev) => {
        if (!prev || prev.code !== payload.code) return prev;
        const nextEditor =
          payload.editor ?? applyEditorPatch(prev.editor, payload.patch);
        return {
          ...prev,
          editor: nextEditor,
          settings:
            nextEditor.layout !== prev.settings.layout
              ? { ...prev.settings, layout: nextEditor.layout }
              : prev.settings,
          ...(payload.selectedIndices
            ? { selectedIndices: payload.selectedIndices }
            : {}),
        };
      });
    };

    const onEditorCursor = (cursor: PartnerCursor) => {
      setPartnerCursor(cursor.active ? cursor : null);
    };

    const onReaction = (event: ReactionEvent) => {
      setReactions((prev) => [...prev, event].slice(-MAX_REACTIONS));
      const timer = window.setTimeout(() => {
        reactionTimersRef.current.delete(timer);
        setReactions((prev) => prev.filter((r) => r.id !== event.id));
      }, 2600);
      reactionTimersRef.current.add(timer);
    };

    const onChat = (msg: ChatMessage) => {
      setMessages((prev) => [...prev, msg].slice(-MAX_MESSAGES));
    };

    const onWebRtcSignal = (payload: {
      senderId: string;
      type: 'offer' | 'answer' | 'ice';
      data: RTCSessionDescriptionInit | RTCIceCandidateInit;
    }) => {
      if (!peerPartnerIdRef.current && payload.senderId) {
        peerPartnerIdRef.current = payload.senderId;
      }
      const pc = ensurePeerConnection();
      if (!pc) return;
      const gen = pcGenerationRef.current;

      enqueuePcTask(gen, async () => {
        if (pcRef.current !== pc || pc.signalingState === 'closed') return;
        try {
          if (payload.type === 'offer' || payload.type === 'answer') {
            const desc = payload.data as RTCSessionDescriptionInit;
            const offerCollision =
              payload.type === 'offer' &&
              (makingOfferRef.current || pc.signalingState !== 'stable');
            const polite = isPolitePeer(
              participantIdRef.current,
              peerPartnerIdRef.current || payload.senderId
            );

            ignoreOfferRef.current = !polite && offerCollision;
            if (ignoreOfferRef.current) return;

            if (
              payload.type === 'offer' &&
              offerCollision &&
              pc.signalingState === 'have-local-offer'
            ) {
              try {
                await pc.setLocalDescription({ type: 'rollback' });
              } catch {
                // Fall back to implicit rollback inside setRemoteDescription
              }
            }

            await pc.setRemoteDescription(desc);
            if (pcGenerationRef.current !== gen) return;

            // Flush buffered ICE candidates now that remote description is applied
            if (pendingIceRef.current.length > 0) {
              const queued = pendingIceRef.current.splice(0);
              for (const candidate of queued) {
                try {
                  await pc.addIceCandidate(candidate);
                } catch {
                  // Ignore stale ICE candidate
                }
              }
            }

            if (payload.type === 'offer') {
              await pc.setLocalDescription();
              if (
                pcGenerationRef.current === gen &&
                pc.localDescription &&
                activeCodeRef.current
              ) {
                socket.emit('webrtc:signal', {
                  code: activeCodeRef.current,
                  type: 'answer',
                  data: pc.localDescription.toJSON(),
                });
              }
            }

            // Flush any deferred negotiation or upgraded recvonly -> sendrecv tracks
            if (
              pcGenerationRef.current === gen &&
              pc.signalingState === 'stable' &&
              (pendingNegotiationRef.current || hasUnsentLocalTrack(pc))
            ) {
              await sendOfferNow(pc, gen);
            }
          } else if (payload.type === 'ice') {
            const candidate = payload.data as RTCIceCandidateInit;
            if (!pc.remoteDescription) {
              pendingIceRef.current.push(candidate);
              return;
            }
            try {
              await pc.addIceCandidate(candidate);
            } catch {
              // Ignore malformed/stale candidate
            }
          }
        } catch {
          // Keep WebRTC resilient to transient signaling races
        }
      });
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onRoomState);
    socket.on('room:selection', onRoomSelection);
    socket.on('session:countdown-start', onCountdownStart);
    socket.on('capture:shot-ready', onShotReady);
    socket.on('editor:patched', onEditorPatched);
    socket.on('editor:cursor', onEditorCursor);
    socket.on('room:reaction', onReaction);
    socket.on('room:chat', onChat);
    socket.on('webrtc:signal', onWebRtcSignal);

    return () => {
      unmountedRef.current = true;
      for (const timer of reactionTimersRef.current) {
        window.clearTimeout(timer);
      }
      reactionTimersRef.current.clear();

      if (extraMicTrackRef.current) {
        try {
          extraMicTrackRef.current.stop();
        } catch {
          // Ignore
        }
        extraMicTrackRef.current = null;
      }

      closePeerConnection();
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [
    applyCountdownPlan,
    closePeerConnection,
    enqueuePcTask,
    ensurePeerConnection,
    reopenHostRoom,
    resetRoomTransientState,
    sendOfferNow,
    syncClock,
    syncRoomIdentityRefs,
  ]);

  // ─── ROOM & SESSION ACTIONS ─────────────────────────────────────────────────

  const createRoom = useCallback(
    async (
      name?: string,
      settings?: Partial<BoothSettings>,
      city?: string,
      preferredCode?: string
    ): Promise<RoomState | null> => {
      const socket = socketRef.current;
      if (!socket) return null;

      const reqSeq = ++requestSeqRef.current;
      const ok = await waitForSocketConnect(socket);
      if (socketRef.current !== socket || requestSeqRef.current !== reqSeq) {
        return null;
      }
      if (!ok) {
        setError('Unable to reach Koma studio server.');
        return null;
      }

      activeNameRef.current = name;
      activeCityRef.current = city;
      resetRoomTransientState();

      return new Promise((resolve) => {
        socket.emit(
          'room:create',
          {
            name,
            city,
            settings,
            ...(preferredCode ? { preferredCode } : {}),
          },
          (ack: {
            ok?: boolean;
            room?: RoomState;
            participantId?: string;
            countdown?: CountdownPlan;
            error?: string;
          }) => {
            if (
              socketRef.current !== socket ||
              requestSeqRef.current !== reqSeq
            ) {
              resolve(null);
              return;
            }
            if (ack?.ok && ack.room && ack.participantId) {
              activeCodeRef.current = ack.room.code;
              syncRoomIdentityRefs(ack.room, ack.participantId);
              writeStoredParticipantId(ack.room.code, ack.participantId);
              writeStoredHostRoom(ack.room.code, {
                participantId: ack.participantId,
                settings: ack.room.settings,
                createdAt: Date.now(),
              });
              setParticipantId(ack.participantId);
              setRoom(ack.room);
              if (ack.countdown) {
                applyCountdownPlan(ack.countdown);
              }
              setError(null);
              void syncClock(socket);
              resolve(ack.room);
            } else {
              setError(ack?.error ?? 'Failed to create room.');
              resolve(null);
            }
          }
        );
      });
    },
    [applyCountdownPlan, resetRoomTransientState, syncClock, syncRoomIdentityRefs]
  );

  const joinRoom = useCallback(
    async (
      code: string,
      name?: string,
      city?: string
    ): Promise<RoomState | null> => {
      const socket = socketRef.current;
      if (!socket) return null;

      const reqSeq = ++requestSeqRef.current;
      const normalized = code.trim().toUpperCase();
      const ok = await waitForSocketConnect(socket);
      if (socketRef.current !== socket || requestSeqRef.current !== reqSeq) {
        return null;
      }
      if (!ok) {
        setError('Unable to reach Koma studio server.');
        return null;
      }

      const hostRecord = readStoredHostRoom(normalized);
      const storedParticipantId =
        readStoredParticipantId(normalized) ?? hostRecord?.participantId;
      activeNameRef.current = name;
      activeCityRef.current = city;
      if (activeCodeRef.current && activeCodeRef.current !== normalized) {
        resetRoomTransientState();
      }

      return new Promise((resolve) => {
        socket.emit(
          'room:join',
          { code: normalized, participantId: storedParticipantId, name, city },
          (ack: {
            ok?: boolean;
            room?: RoomState;
            participantId?: string;
            countdown?: CountdownPlan;
            error?: string;
          }) => {
            if (
              socketRef.current !== socket ||
              requestSeqRef.current !== reqSeq
            ) {
              resolve(null);
              return;
            }
            if (ack?.ok && ack.room && ack.participantId) {
              activeCodeRef.current = ack.room.code;
              syncRoomIdentityRefs(ack.room, ack.participantId);
              writeStoredParticipantId(ack.room.code, ack.participantId);
              setParticipantId(ack.participantId);
              setRoom(ack.room);
              if (ack.countdown) {
                applyCountdownPlan(ack.countdown);
              }
              setError(null);
              void syncClock(socket);
              resolve(ack.room);
              return;
            }

            // If this browser created this room recently, silently reopen the exact same 5-letter code.
            if (ack?.error === 'NOT_FOUND' && hostRecord) {
              void reopenHostRoom(
                socket,
                normalized,
                hostRecord,
                name,
                city,
                () =>
                  socketRef.current === socket &&
                  requestSeqRef.current === reqSeq
              ).then((recovered) => {
                if (
                  !recovered &&
                  socketRef.current === socket &&
                  requestSeqRef.current === reqSeq
                ) {
                  setError('Room not found. Double-check the 5-letter code.');
                }
                resolve(recovered);
              });
              return;
            }

            const message =
              ack?.error === 'NOT_FOUND'
                ? 'Room not found. Double-check the 5-letter code.'
                : ack?.error === 'ROOM_FULL'
                  ? 'This Duo room already has two people inside.'
                  : ack?.error === 'INVALID_CODE'
                    ? 'Please enter a valid 5-letter room code.'
                    : 'Failed to join room.';
            setError(message);
            resolve(null);
          }
        );
      });
    },
    [
      applyCountdownPlan,
      reopenHostRoom,
      resetRoomTransientState,
      syncClock,
      syncRoomIdentityRefs,
    ]
  );

  const updateProfile = useCallback(
    (profile: { name?: string; city?: string; mirrored?: boolean }) => {
      if (profile.name !== undefined) {
        activeNameRef.current = profile.name;
      }
      if (profile.city !== undefined) {
        activeCityRef.current = profile.city;
      }
      const socket = socketRef.current;
      const code = activeCodeRef.current;
      if (!socket || !code) return;
      socket.emit('room:update-profile', {
        code,
        ...(profile.name !== undefined ? { name: profile.name } : {}),
        ...(profile.city !== undefined ? { city: profile.city } : {}),
        ...(profile.mirrored !== undefined
          ? { mirrored: profile.mirrored }
          : {}),
      });
    },
    []
  );

  const updateSettings = useCallback((settings: Partial<BoothSettings>) => {
    const socket = socketRef.current;
    const code = activeCodeRef.current;
    if (!socket || !code) return;
    updateStoredHostRoomSettings(code, settings);
    socket.emit('room:update-settings', { code, settings });
  }, []);

  const swapSeats = useCallback(() => {
    const socket = socketRef.current;
    const code = activeCodeRef.current;
    if (!socket || !code) return;
    socket.emit('room:swap-seats', { code });
  }, []);

  const setReady = useCallback((ready: boolean) => {
    const socket = socketRef.current;
    const code = activeCodeRef.current;
    if (!socket || !code) return;
    socket.emit(
      'room:set-ready',
      { code, ready },
      (ack?: { ok?: boolean; room?: RoomState; countdown?: CountdownPlan }) => {
        if (ack?.countdown) {
          applyCountdownPlan(ack.countdown);
        }
      }
    );
  }, [applyCountdownPlan]);

  const setPhase = useCallback((phase: RoomPhase) => {
    const socket = socketRef.current;
    const code = activeCodeRef.current;
    if (!socket || !code) return;
    socket.emit('room:set-phase', { code, phase });
  }, []);

  const submitFrame = useCallback(
    async (
      shotIndex: number,
      dataUrl: string,
      liveFrames?: string[]
    ): Promise<boolean> => {
      const targetCode = activeCodeRef.current;
      if (!targetCode) return false;

      const NON_RETRYABLE = new Set([
        'INVALID_FRAME',
        'INVALID_LIVE_FRAMES',
        'FRAME_TOO_LARGE',
        'FRAME_REJECTED',
      ]);

      for (let attempt = 0; attempt < 3; attempt++) {
        if (unmountedRef.current || activeCodeRef.current !== targetCode) {
          return false;
        }
        const socket = socketRef.current;
        if (!socket) return false;

        if (!socket.connected) {
          const reconnected = await waitForSocketConnect(socket, 4000);
          if (
            !reconnected ||
            unmountedRef.current ||
            socketRef.current !== socket ||
            activeCodeRef.current !== targetCode
          ) {
            continue;
          }
        }

        const result = await new Promise<{ ok: boolean; error?: string }>(
          (resolve) => {
            const timer = window.setTimeout(
              () => resolve({ ok: false, error: 'TIMEOUT' }),
              12_000
            );
            socket.emit(
              'capture:frame',
              { code: targetCode, shotIndex, dataUrl, liveFrames },
              (ack?: { ok?: boolean; error?: string }) => {
                window.clearTimeout(timer);
                resolve({ ok: Boolean(ack?.ok), error: ack?.error });
              }
            );
          }
        );

        if (result.ok) return true;
        if (result.error && NON_RETRYABLE.has(result.error)) return false;

        if (attempt < 2) {
          await new Promise((r) => window.setTimeout(r, 600 * (attempt + 1)));
        }
      }

      return false;
    },
    []
  );

  const toggleSelection = useCallback((shotIndex: number) => {
    const socket = socketRef.current;
    const code = activeCodeRef.current;
    if (!socket || !code) return;
    socket.emit('selection:toggle', { code, shotIndex });
  }, []);

  const confirmSelection = useCallback(() => {
    const socket = socketRef.current;
    const code = activeCodeRef.current;
    if (!socket || !code) return;
    socket.emit('selection:confirm', { code });
  }, []);

  const sendEditorPatch = useCallback((patch: EditorPatch) => {
    const socket = socketRef.current;
    const code = activeCodeRef.current;

    // Optimistic local update for zero-latency sticker drag / doodle strokes
    setRoom((prev) => {
      if (!prev) return prev;
      const nextEditor = applyEditorPatch(prev.editor, patch);
      return {
        ...prev,
        editor: nextEditor,
        settings:
          nextEditor.layout !== prev.settings.layout
            ? { ...prev.settings, layout: nextEditor.layout }
            : prev.settings,
      };
    });

    if (!socket || !code) return;
    socket.emit(
      'editor:patch',
      { code, patch },
      (ack?: {
        ok?: boolean;
        editor?: EditorState;
        selectedIndices?: number[];
      }) => {
        if (!ack) return;
        // Reconcile rejected patches (e.g. concurrent sticker limit or rate limit) or auto-filled selections
        if (!ack.ok && ack.editor) {
          setRoom((prev) =>
            prev && prev.code === code
              ? {
                  ...prev,
                  editor: ack.editor!,
                  settings:
                    ack.editor!.layout !== prev.settings.layout
                      ? { ...prev.settings, layout: ack.editor!.layout }
                      : prev.settings,
                }
              : prev
          );
        } else if (ack.ok && ack.selectedIndices) {
          setRoom((prev) =>
            prev && prev.code === code
              ? { ...prev, selectedIndices: ack.selectedIndices! }
              : prev
          );
        }
      }
    );
  }, []);

  const sendCursor = useCallback(
    (cursor: { x: number; y: number; active: boolean }) => {
      const socket = socketRef.current;
      const code = activeCodeRef.current;
      if (!socket || !code) return;
      socket.emit('editor:cursor', { code, ...cursor });
    },
    []
  );

  const sendReaction = useCallback((emoji: string, x?: number) => {
    const socket = socketRef.current;
    const code = activeCodeRef.current;
    if (!socket || !code) return;
    socket.emit('room:reaction', { code, emoji, x });
  }, []);

  const sendChat = useCallback((text: string) => {
    const socket = socketRef.current;
    const code = activeCodeRef.current;
    if (!socket || !code || !text.trim()) return;
    socket.emit('room:chat', { code, text });
  }, []);

  const attachLocalStream = useCallback(
    (stream: MediaStream | null) => {
      localStreamRef.current = stream;
      if (stream) {
        const streamAudioTracks = stream.getAudioTracks();
        for (const audioTrack of streamAudioTracks) {
          audioTrack.enabled = micEnabledRef.current;
        }
        // Release lazily acquired mic track if the new stream already carries its own audio track
        if (
          streamAudioTracks.length > 0 &&
          extraMicTrackRef.current &&
          !streamAudioTracks.includes(extraMicTrackRef.current)
        ) {
          try {
            extraMicTrackRef.current.stop();
          } catch {
            // ignore
          }
          extraMicTrackRef.current = null;
        }
      }
      if (pcRef.current && pcRef.current.signalingState !== 'closed') {
        syncTracksToPeer(pcRef.current, stream);
      }
    },
    [syncTracksToPeer]
  );

  const toggleMic = useCallback(() => {
    const next = !micEnabledRef.current;
    micEnabledRef.current = next;
    setMicEnabled(next);

    const stream = localStreamRef.current;
    const audioTracks = stream?.getAudioTracks() ?? [];
    if (audioTracks.length > 0) {
      for (const track of audioTracks) {
        track.enabled = next;
      }
      return;
    }

    if (extraMicTrackRef.current) {
      extraMicTrackRef.current.enabled = next;
      return;
    }

    // Lazily acquire microphone track only when user explicitly unmutes
    if (
      next &&
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices?.getUserMedia
    ) {
      void navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((audioStream) => {
          const track = audioStream.getAudioTracks()[0];
          if (!track) return;
          if (unmountedRef.current) {
            track.stop();
            return;
          }
          track.enabled = micEnabledRef.current;
          extraMicTrackRef.current = track;
          if (pcRef.current && pcRef.current.signalingState !== 'closed') {
            syncTracksToPeer(pcRef.current, localStreamRef.current);
          }
        })
        .catch(() => {
          if (unmountedRef.current) return;
          micEnabledRef.current = false;
          setMicEnabled(false);
        });
    }
  }, [syncTracksToPeer]);

  const remoteVideoStatus: RemoteVideoStatus = !partnerConnected
    ? 'idle'
    : iceFailed
      ? 'failed'
      : hasLiveVideoTrack(remoteStream)
        ? 'connected'
        : 'connecting';

  return {
    connected,
    error,
    room,
    participantId,
    me,
    partner,
    clockOffsetMs,
    remoteStream,
    remoteVideoStatus,
    retryPartnerVideo,
    micEnabled,
    toggleMic,
    countdownPlan,
    partnerCursor,
    reactions,
    messages,
    createRoom,
    joinRoom,
    updateProfile,
    updateSettings,
    swapSeats,
    setReady,
    setPhase,
    submitFrame,
    toggleSelection,
    confirmSelection,
    sendEditorPatch,
    sendCursor,
    sendReaction,
    sendChat,
    attachLocalStream,
  };
}
