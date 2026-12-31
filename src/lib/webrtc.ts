export type RemoteVideoStatus = 'idle' | 'connecting' | 'connected' | 'failed';

export interface IceServerEnv {
  turnUrl?: string;
  turnUsername?: string;
  turnCredential?: string;
}

export interface PeerTrackRefs {
  videoSender: RTCRtpSender | null;
  audioSender: RTCRtpSender | null;
}

const DEFAULT_STUN_URLS = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
];

export function buildIceServers(env?: IceServerEnv): RTCIceServer[] {
  const servers: RTCIceServer[] = [{ urls: DEFAULT_STUN_URLS }];
  const rawTurnUrl = env ? env.turnUrl : process.env.NEXT_PUBLIC_TURN_URL;
  const turnUrls = (rawTurnUrl ?? '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);

  if (turnUrls.length > 0) {
    const username = env
      ? env.turnUsername
      : process.env.NEXT_PUBLIC_TURN_USERNAME;
    const credential = env
      ? env.turnCredential
      : process.env.NEXT_PUBLIC_TURN_CREDENTIAL;

    servers.push({
      urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls,
      ...(username ? { username } : {}),
      ...(credential ? { credential } : {}),
    });
  }
  return servers;
}

/**
 * Deterministic tie-breaker for WebRTC Perfect Negotiation.
 * Stable across Seat Swaps and available synchronously before React effects run.
 */
export function isPolitePeer(
  myId: string | null | undefined,
  partnerId: string | null | undefined
): boolean {
  return Boolean(myId && partnerId && myId > partnerId);
}

function isTransceiverStopped(t: RTCRtpTransceiver): boolean {
  return t.direction === 'stopped' || t.currentDirection === 'stopped';
}

function findActiveTransceiver(
  pc: RTCPeerConnection,
  kind: 'video' | 'audio',
  knownSender: RTCRtpSender | null
): RTCRtpTransceiver | null {
  if (typeof pc.getTransceivers !== 'function') return null;
  const transceivers = pc.getTransceivers();
  if (knownSender) {
    const bySender = transceivers.find(
      (t) => !isTransceiverStopped(t) && t.sender === knownSender
    );
    if (bySender) return bySender;
  }
  return (
    transceivers.find(
      (t) =>
        !isTransceiverStopped(t) &&
        (t.sender.track?.kind === kind || t.receiver.track?.kind === kind)
    ) ?? null
  );
}

/**
 * Sync local video & audio tracks onto an RTCPeerConnection.
 * Upgrades recvonly/inactive transceivers to sendrecv (triggering renegotiation)
 * while preserving zero-renegotiation replaceTrack during Front/Back camera flips.
 */
export function syncPeerTracks(
  pc: RTCPeerConnection,
  stream: MediaStream | null,
  refs: PeerTrackRefs,
  extraAudioTrack: MediaStreamTrack | null,
  micEnabled: boolean
): { needsNegotiation: boolean } {
  const videoTrack = stream?.getVideoTracks()[0] ?? null;
  const audioTrack = stream?.getAudioTracks()[0] ?? extraAudioTrack ?? null;

  if (audioTrack) {
    audioTrack.enabled = micEnabled;
  }

  let needsNegotiation = false;

  const syncKind = (
    kind: 'video' | 'audio',
    track: MediaStreamTrack | null,
    existingSender: RTCRtpSender | null
  ): RTCRtpSender | null => {
    const transceiver = findActiveTransceiver(pc, kind, existingSender);
    const sender =
      transceiver?.sender ??
      existingSender ??
      pc.getSenders().find((s) => s.track?.kind === kind) ??
      null;

    if (sender) {
      void sender.replaceTrack(track).catch(() => {});
      if (
        track &&
        transceiver &&
        (transceiver.direction === 'recvonly' ||
          transceiver.direction === 'inactive')
      ) {
        if (typeof sender.setStreams === 'function') {
          const targetStream =
            stream ??
            (typeof MediaStream !== 'undefined'
              ? new MediaStream([track])
              : null);
          if (targetStream) {
            try {
              sender.setStreams(targetStream);
            } catch {
              // Ignore browsers that reject setStreams on pre-negotiated senders
            }
          }
        }
        transceiver.direction = 'sendrecv';
        needsNegotiation = true;
      }
      return sender;
    }

    if (track) {
      const targetStream =
        stream ??
        (typeof MediaStream !== 'undefined' ? new MediaStream([track]) : null);
      if (targetStream) {
        needsNegotiation = true;
        return pc.addTrack(track, targetStream);
      }
    }

    return null;
  };

  refs.videoSender = syncKind('video', videoTrack, refs.videoSender);
  refs.audioSender = syncKind('audio', audioTrack, refs.audioSender);

  return { needsNegotiation };
}

/**
 * True when we have a local track we intend to send, but the negotiated
 * currentDirection is not yet sending (e.g. upgraded from recvonly).
 * Returns false when the remote side has no camera (our currentDirection is sendonly).
 */
export function hasUnsentLocalTrack(pc: RTCPeerConnection): boolean {
  if (typeof pc.getTransceivers !== 'function') return false;
  return pc
    .getTransceivers()
    .some(
      (t) =>
        !isTransceiverStopped(t) &&
        t.sender.track !== null &&
        (t.direction === 'sendrecv' || t.direction === 'sendonly') &&
        t.currentDirection !== 'sendrecv' &&
        t.currentDirection !== 'sendonly'
    );
}

/**
 * Build a fresh MediaStream containing only live (non-ended) unique tracks so
 * React always receives a new object reference when tracks arrive or unmute.
 */
export function buildLiveRemoteStream(
  tracks: Iterable<MediaStreamTrack>
): MediaStream | null {
  const unique = new Map<string, MediaStreamTrack>();
  for (const track of tracks) {
    if (track.readyState !== 'ended') {
      unique.set(track.id, track);
    }
  }
  if (unique.size === 0 || typeof MediaStream === 'undefined') {
    return null;
  }
  return new MediaStream(Array.from(unique.values()));
}

export function hasLiveVideoTrack(
  stream: MediaStream | null | undefined
): boolean {
  return Boolean(
    stream?.getVideoTracks().some((t) => t.readyState === 'live')
  );
}

export interface PlayableVideoLike {
  muted: boolean;
  play: () => Promise<void>;
}

/**
 * Attempt unmuted playback first; on browser autoplay block (e.g. NotAllowedError),
 * fall back to muted playback so live video renders immediately without freezing.
 */
export async function playRemoteVideoWithFallback(
  video: PlayableVideoLike
): Promise<'playing' | 'muted' | 'aborted'> {
  video.muted = false;
  try {
    await video.play();
    return 'playing';
  } catch (err: unknown) {
    if (
      err &&
      typeof err === 'object' &&
      'name' in err &&
      (err as { name?: unknown }).name === 'AbortError'
    ) {
      return 'aborted';
    }
    video.muted = true;
    try {
      await video.play();
    } catch {
      // Leave muted so loadedmetadata / user tap can retry cleanly
    }
    return 'muted';
  }
}
