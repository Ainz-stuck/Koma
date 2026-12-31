import { describe, expect, it, vi } from 'vitest';
import {
  buildIceServers,
  buildLiveRemoteStream,
  hasLiveVideoTrack,
  hasUnsentLocalTrack,
  isPolitePeer,
  playRemoteVideoWithFallback,
  syncPeerTracks,
  type PeerTrackRefs,
} from '@/lib/webrtc';

interface FakeTrack {
  id: string;
  kind: 'video' | 'audio';
  readyState: MediaStreamTrackState;
  enabled: boolean;
}

class FakeMediaStream {
  private tracks: FakeTrack[];
  constructor(tracks: FakeTrack[] = []) {
    this.tracks = [...tracks];
  }
  getTracks() {
    return [...this.tracks];
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
}

function makeTrack(
  kind: 'video' | 'audio',
  id: string,
  readyState: MediaStreamTrackState = 'live'
): MediaStreamTrack {
  return {
    id,
    kind,
    readyState,
    enabled: true,
  } as unknown as MediaStreamTrack;
}

interface FakeTransceiver {
  direction: RTCRtpTransceiverDirection;
  currentDirection: RTCRtpTransceiverDirection | null;
  sender: {
    track: MediaStreamTrack | null;
    streams: MediaStream[];
    replaceTrack: ReturnType<typeof vi.fn>;
    setStreams: ReturnType<typeof vi.fn>;
  };
  receiver: {
    track: MediaStreamTrack;
  };
}

function makeTransceiver(
  kind: 'video' | 'audio',
  direction: RTCRtpTransceiverDirection,
  currentDirection: RTCRtpTransceiverDirection | null,
  senderTrack: MediaStreamTrack | null = null
): FakeTransceiver {
  const sender = {
    track: senderTrack,
    streams: [] as MediaStream[],
    replaceTrack: vi.fn(async (next: MediaStreamTrack | null) => {
      sender.track = next;
    }),
    setStreams: vi.fn((...streams: MediaStream[]) => {
      sender.streams = streams;
    }),
  };
  return {
    direction,
    currentDirection,
    sender,
    receiver: { track: makeTrack(kind, `remote-${kind}`) },
  };
}

function makeFakePc(transceivers: FakeTransceiver[] = []) {
  const addTrack = vi.fn((track: MediaStreamTrack, stream: MediaStream) => {
    const t = makeTransceiver(
      track.kind as 'video' | 'audio',
      'sendrecv',
      null,
      track
    );
    t.sender.streams = [stream];
    transceivers.push(t);
    return t.sender as unknown as RTCRtpSender;
  });

  const pc = {
    getTransceivers: () => transceivers as unknown as RTCRtpTransceiver[],
    getSenders: () =>
      transceivers.map((t) => t.sender as unknown as RTCRtpSender),
    addTrack,
  } as unknown as RTCPeerConnection;

  return { pc, transceivers, addTrack };
}

describe('webrtc helpers', () => {
  it('upgrades Guest recvonly transceivers to sendrecv when camera opens after Host offer', async () => {
    // Reproduces the Host-first / Guest-joins-before-camera-ready scenario:
    // Guest answered Host's initial offer in recvonly mode with null sender tracks.
    const videoTx = makeTransceiver('video', 'recvonly', 'recvonly', null);
    const audioTx = makeTransceiver('audio', 'recvonly', 'recvonly', null);
    const { pc, addTrack } = makeFakePc([videoTx, audioTx]);
    const refs: PeerTrackRefs = { videoSender: null, audioSender: null };

    const localVideo = makeTrack('video', 'guest-cam-1');
    const localAudio = makeTrack('audio', 'guest-mic-1');
    const localStream = new FakeMediaStream([
      localVideo as unknown as FakeTrack,
      localAudio as unknown as FakeTrack,
    ]) as unknown as MediaStream;

    const result = syncPeerTracks(pc, localStream, refs, null, false);

    // Must reuse existing transceivers (no duplicate m= lines), bind stream,
    // upgrade recvonly -> sendrecv, mute audio by default, and trigger renegotiation.
    expect(addTrack).not.toHaveBeenCalled();
    expect(result.needsNegotiation).toBe(true);
    expect(videoTx.sender.replaceTrack).toHaveBeenCalledWith(localVideo);
    expect(videoTx.sender.setStreams).toHaveBeenCalledWith(localStream);
    expect(videoTx.direction).toBe('sendrecv');
    expect(audioTx.sender.replaceTrack).toHaveBeenCalledWith(localAudio);
    expect(audioTx.direction).toBe('sendrecv');
    expect(localAudio.enabled).toBe(false);

    // Before Host answers the renegotiation offer, currentDirection is still recvonly -> unsent!
    await Promise.resolve();
    expect(hasUnsentLocalTrack(pc)).toBe(true);

    // After Host answers and currentDirection settles to sendrecv -> no further negotiation needed.
    videoTx.currentDirection = 'sendrecv';
    audioTx.currentDirection = 'sendrecv';
    expect(hasUnsentLocalTrack(pc)).toBe(false);
  });

  it('swaps Front/Back camera on an active sendrecv transceiver with zero renegotiation', () => {
    const frontTrack = makeTrack('video', 'front-cam');
    const backTrack = makeTrack('video', 'back-cam');
    const videoTx = makeTransceiver('video', 'sendrecv', 'sendrecv', frontTrack);
    const { pc, addTrack } = makeFakePc([videoTx]);
    const refs: PeerTrackRefs = {
      videoSender: videoTx.sender as unknown as RTCRtpSender,
      audioSender: null,
    };

    const nextStream = new FakeMediaStream([
      backTrack as unknown as FakeTrack,
    ]) as unknown as MediaStream;

    const result = syncPeerTracks(pc, nextStream, refs, null, false);

    expect(addTrack).not.toHaveBeenCalled();
    expect(videoTx.sender.replaceTrack).toHaveBeenCalledWith(backTrack);
    expect(videoTx.sender.setStreams).not.toHaveBeenCalled();
    expect(videoTx.direction).toBe('sendrecv');
    expect(result.needsNegotiation).toBe(false);
    expect(hasUnsentLocalTrack(pc)).toBe(false);
  });

  it('upgrades recvonly audio transceiver when user enables mic lazily via toggleMic', () => {
    const audioTx = makeTransceiver('audio', 'recvonly', 'recvonly', null);
    const { pc } = makeFakePc([audioTx]);
    const refs: PeerTrackRefs = { videoSender: null, audioSender: null };
    const extraMic = makeTrack('audio', 'lazy-mic');

    const prevMediaStream = globalThis.MediaStream;
    globalThis.MediaStream = FakeMediaStream as unknown as typeof MediaStream;
    try {
      const result = syncPeerTracks(pc, null, refs, extraMic, true);
      expect(result.needsNegotiation).toBe(true);
      expect(audioTx.sender.replaceTrack).toHaveBeenCalledWith(extraMic);
      expect(audioTx.direction).toBe('sendrecv');
      expect(extraMic.enabled).toBe(true);
    } finally {
      globalThis.MediaStream = prevMediaStream;
    }
  });

  it('does not loop offers on Host when Guest has no camera (currentDirection === sendonly)', () => {
    const hostVideo = makeTrack('video', 'host-cam');
    const videoTx = makeTransceiver('video', 'sendrecv', 'sendonly', hostVideo);
    const { pc } = makeFakePc([videoTx]);

    expect(hasUnsentLocalTrack(pc)).toBe(false);
  });

  it('adds tracks normally when Host creates PeerConnection before any offer/answer', () => {
    const { pc, addTrack, transceivers } = makeFakePc([]);
    const refs: PeerTrackRefs = { videoSender: null, audioSender: null };
    const hostVideo = makeTrack('video', 'host-cam');
    const stream = new FakeMediaStream([
      hostVideo as unknown as FakeTrack,
    ]) as unknown as MediaStream;

    const result = syncPeerTracks(pc, stream, refs, null, false);

    expect(result.needsNegotiation).toBe(true);
    expect(addTrack).toHaveBeenCalledWith(hostVideo, stream);
    expect(transceivers).toHaveLength(1);
    expect(refs.videoSender).toBe(transceivers[0].sender);
  });

  it('picks exactly one deterministic polite peer regardless of seat swaps', () => {
    expect(isPolitePeer('peer-a', 'peer-b')).toBe(false);
    expect(isPolitePeer('peer-b', 'peer-a')).toBe(true);
    expect(isPolitePeer('same', 'same')).toBe(false);
    expect(isPolitePeer(null, 'peer-b')).toBe(false);
  });

  it('builds fallback STUN servers and splits comma-separated multi-transport TURN URLs', () => {
    const stunOnly = buildIceServers({ turnUrl: '' });
    expect(stunOnly).toEqual([
      {
        urls: [
          'stun:stun.l.google.com:19302',
          'stun:stun1.l.google.com:19302',
        ],
      },
    ]);

    const withTurn = buildIceServers({
      turnUrl:
        'turn:relay.example.com:80, turn:relay.example.com:443?transport=tcp , turns:relay.example.com:443',
      turnUsername: 'koma',
      turnCredential: 'secret',
    });
    expect(withTurn).toHaveLength(2);
    expect(withTurn[1]).toEqual({
      urls: [
        'turn:relay.example.com:80',
        'turn:relay.example.com:443?transport=tcp',
        'turns:relay.example.com:443',
      ],
      username: 'koma',
      credential: 'secret',
    });
  });

  it('builds fresh MediaStream instances, prunes ended tracks, and detects live video', () => {
    const prevMediaStream = globalThis.MediaStream;
    globalThis.MediaStream = FakeMediaStream as unknown as typeof MediaStream;
    try {
      const liveAudio = makeTrack('audio', 'a1', 'live');
      const endedVideo = makeTrack('video', 'v-dead', 'ended');
      const liveVideo = makeTrack('video', 'v-live', 'live');

      const audioOnly = buildLiveRemoteStream([liveAudio, endedVideo]);
      expect(audioOnly?.getTracks()).toHaveLength(1);
      expect(hasLiveVideoTrack(audioOnly)).toBe(false);

      const withVideoA = buildLiveRemoteStream([liveAudio, liveVideo]);
      const withVideoB = buildLiveRemoteStream([liveAudio, liveVideo]);
      expect(withVideoA).not.toBe(withVideoB);
      expect(hasLiveVideoTrack(withVideoA)).toBe(true);

      expect(buildLiveRemoteStream([endedVideo])).toBeNull();
    } finally {
      globalThis.MediaStream = prevMediaStream;
    }
  });

  it('falls back to muted video playback on autoplay NotAllowedError and ignores AbortError', async () => {
    const okVideo = {
      muted: true,
      play: vi.fn(async () => {}),
    };
    expect(await playRemoteVideoWithFallback(okVideo)).toBe('playing');
    expect(okVideo.muted).toBe(false);

    let attempts = 0;
    const blockedVideo = {
      muted: false,
      play: vi.fn(async () => {
        attempts += 1;
        if (attempts === 1) {
          throw Object.assign(new Error('Autoplay blocked'), {
            name: 'NotAllowedError',
          });
        }
      }),
    };
    expect(await playRemoteVideoWithFallback(blockedVideo)).toBe('muted');
    expect(blockedVideo.muted).toBe(true);
    expect(blockedVideo.play).toHaveBeenCalledTimes(2);

    const abortedVideo = {
      muted: false,
      play: vi.fn(async () => {
        throw Object.assign(new Error('Interrupted by new load'), {
          name: 'AbortError',
        });
      }),
    };
    expect(await playRemoteVideoWithFallback(abortedVideo)).toBe('aborted');
    expect(abortedVideo.muted).toBe(false);
    expect(abortedVideo.play).toHaveBeenCalledTimes(1);
  });
});
