'use client';

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useParams, usePathname, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpRight,
  CircleNotch,
  Microphone,
  MicrophoneSlash,
  Users,
  WarningCircle,
} from '@phosphor-icons/react';
import dynamic from 'next/dynamic';
import { BoothLobby } from '@/components/booth/BoothLobby';
import { KomaEmblem } from '@/components/brand/KomaLogo';
import { JoinRoomForm } from '@/components/home/JoinRoomForm';

function DuoStageLoading({ label }: { label: string }) {
  return (
    <div
      className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 bg-darkroom px-6 text-center text-[#F5F5F7]"
      role="status"
      aria-live="polite"
    >
      <CircleNotch size={28} weight="light" className="animate-spin text-accent-fg" aria-hidden="true" />
      <p className="font-mono text-xs tracking-[0.18em] text-[#F5F5F7]/75 uppercase">
        {label}
      </p>
    </div>
  );
}

const CaptureStage = dynamic(
  () => import('@/components/booth/CaptureStage').then((m) => m.CaptureStage),
  { loading: () => <DuoStageLoading label="Preparing synced capture…" /> }
);
const ShotSelector = dynamic(
  () => import('@/components/booth/ShotSelector').then((m) => m.ShotSelector),
  { loading: () => <DuoStageLoading label="Opening shared contact sheet…" /> }
);
const StripEditor = dynamic(
  () => import('@/components/editor/StripEditor').then((m) => m.StripEditor),
  { loading: () => <DuoStageLoading label="Loading collaborative studio…" /> }
);
import {
  BezelCard,
  Eyebrow,
  IslandLink,
  Reveal,
} from '@/components/ui/StudioPrimitives';
import { useMediaPipeHandles } from '@/hooks/useBoothVision';
import { useDuoRoom } from '@/hooks/useDuoRoom';
import {
  listVideoDevices,
  startCameraStream,
  stopMediaStream,
} from '@/lib/camera';
import { BOOTH_STYLES, getBoothStyleById } from '@/lib/presets';
import {
  readUserProfile,
  writeUserProfile,
  type UserProfile,
} from '@/lib/profile';
import {
  getRequiredShotCount,
  type BoothSettings,
  type BoothStyleId,
  type FacePropId,
} from '@/types/booth';

const VALID_STYLES = new Set<BoothStyleId>(BOOTH_STYLES.map((s) => s.id));

function parseStyleParam(raw: string | null): BoothStyleId | null {
  if (raw && raw !== 'upload' && VALID_STYLES.has(raw as BoothStyleId)) {
    return raw as BoothStyleId;
  }
  return null;
}

function DuoRoomInner() {
  const params = useParams<{ code: string }>();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const rawCode = Array.isArray(params?.code)
    ? params.code[0]
    : (params?.code ?? '');
  const styleParam = parseStyleParam(searchParams.get('style'));

  const duo = useDuoRoom();
  const {
    connected,
    error,
    room,
    me,
    partner,
    clockOffsetMs,
    remoteStream,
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
  } = duo;

  const [initializingRoom, setInitializingRoom] = useState(true);
  const initKeyRef = useRef<string | null>(null);
  const roomCodeRef = useRef<string | null>(null);
  roomCodeRef.current = room?.code ?? null;

  // Local camera state (separate user-selected device from auto-detected active device to avoid double-start)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [requestedDeviceId, setRequestedDeviceId] = useState<
    string | undefined
  >(undefined);
  const [activeDeviceId, setActiveDeviceId] = useState<string | undefined>(
    undefined
  );
  const [mirror, setMirror] = useState<boolean>(true);
  const [cameraAttempt, setCameraAttempt] = useState<number>(0);

  // Local Name & City identity (hydrated from localStorage + debounced room sync)
  const [profile, setProfile] = useState<UserProfile>({ name: '', city: '' });
  const profileRef = useRef<UserProfile>({ name: '', city: '' });
  const profileSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const initial = readUserProfile();
    profileRef.current = initial;
    setProfile(initial);
  }, []);

  const flushProfileSync = useCallback(() => {
    if (profileSyncTimerRef.current !== null) {
      window.clearTimeout(profileSyncTimerRef.current);
      profileSyncTimerRef.current = null;
      updateProfile({
        name: profileRef.current.name,
        city: profileRef.current.city,
      });
    }
  }, [updateProfile]);

  const handleUpdateProfile = useCallback(
    (next: { name: string; city: string }) => {
      profileRef.current = next;
      setProfile(next);
      writeUserProfile(next);
      if (profileSyncTimerRef.current !== null) {
        window.clearTimeout(profileSyncTimerRef.current);
      }
      profileSyncTimerRef.current = window.setTimeout(() => {
        profileSyncTimerRef.current = null;
        updateProfile({ name: next.name, city: next.city });
      }, 350);
    },
    [updateProfile]
  );

  const handleToggleMirror = useCallback(() => {
    setMirror((prev) => {
      const next = !prev;
      updateProfile({ mirrored: next });
      return next;
    });
  }, [updateProfile]);

  const handleToggleReady = useCallback(
    (ready: boolean) => {
      flushProfileSync();
      setReady(ready);
    },
    [flushProfileSync, setReady]
  );

  // Local per-person AR Face Prop selection
  const [faceProp, setFaceProp] = useState<FacePropId>('none');

  // Create or Join Duo Room on mount / code change once socket is connected.
  // Keep room?.code out of deps so incoming room:state frames never cancel or re-fire createRoom().
  useEffect(() => {
    if (!rawCode) return;
    const normalized = rawCode.trim().toUpperCase();
    const isNew = normalized === 'NEW';

    // Already in a room (including after /room/new replaced URL in place and socket reconnected)
    if (
      (isNew && roomCodeRef.current) ||
      (!isNew && roomCodeRef.current === normalized)
    ) {
      setInitializingRoom(false);
      return;
    }

    // Gate on active socket connection so React StrictMode's throwaway mount #1
    // never fires a premature create/join or locks out mount #2.
    if (!connected) return;

    const key = `${normalized}:${styleParam ?? ''}`;
    if (initKeyRef.current === key) return;
    initKeyRef.current = key;

    let cancelled = false;
    let completed = false;
    setInitializingRoom(true);

    const storedProfile = readUserProfile();
    const initialName = storedProfile.name || undefined;
    const initialCity = storedProfile.city || undefined;

    if (isNew) {
      const styleDef = styleParam ? getBoothStyleById(styleParam) : null;
      const initialSettings: Partial<BoothSettings> | undefined = styleDef
        ? {
            style: styleDef.id,
            splitScene: styleDef.splitScene,
            posePrompts: styleDef.posePrompts,
          }
        : undefined;

      createRoom(initialName, initialSettings, initialCity)
        .then((created) => {
          completed = true;
          if (cancelled) return;
          if (created) {
            if (styleDef) {
              sendEditorPatch({ type: 'set-filter', filter: styleDef.filter });
              sendEditorPatch({
                type: 'set-frame',
                frameTheme: styleDef.frameTheme,
              });
            }
            // Keep initKeyRef === key ('NEW:') so a later socket reconnect never spawns a duplicate room.
            if (typeof window !== 'undefined') {
              window.history.replaceState(null, '', `/room/${created.code}`);
            }
          } else {
            initKeyRef.current = null;
          }
          setInitializingRoom(false);
        })
        .catch(() => {
          completed = true;
          if (!cancelled) {
            initKeyRef.current = null;
            setInitializingRoom(false);
          }
        });
    } else {
      joinRoom(normalized, initialName, initialCity)
        .then((joined) => {
          completed = true;
          if (cancelled) return;
          if (joined) {
            initKeyRef.current = `${joined.code}:`;
            if (joined.code !== normalized && typeof window !== 'undefined') {
              window.history.replaceState(null, '', `/room/${joined.code}`);
            }
          } else {
            initKeyRef.current = null;
          }
          setInitializingRoom(false);
        })
        .catch(() => {
          completed = true;
          if (!cancelled) {
            initKeyRef.current = null;
            setInitializingRoom(false);
          }
        });
    }

    return () => {
      cancelled = true;
      if (!completed && initKeyRef.current === key) {
        initKeyRef.current = null;
      }
    };
  }, [
    connected,
    rawCode,
    styleParam,
    createRoom,
    joinRoom,
    sendEditorPatch,
  ]);

  // Start local camera + optional mic only once room exists (never prompt on invalid/full room errors)
  const hasRoom = Boolean(room);

  useEffect(() => {
    if (!hasRoom) {
      if (localStreamRef.current) {
        attachLocalStream(null);
        stopMediaStream(localStreamRef.current);
        localStreamRef.current = null;
        setLocalStream(null);
      }
      return;
    }

    let cancelled = false;
    setCameraError(null);

    startCameraStream({ deviceId: requestedDeviceId, audio: true })
      .then(async (stream) => {
        if (cancelled) {
          stopMediaStream(stream);
          return;
        }
        if (localStreamRef.current && localStreamRef.current !== stream) {
          stopMediaStream(localStreamRef.current);
        }
        localStreamRef.current = stream;
        setLocalStream(stream);
        attachLocalStream(stream);

        const videoDevices = await listVideoDevices();
        if (!cancelled) {
          setDevices(videoDevices);
          const activeTrack = stream.getVideoTracks()[0];
          const activeId = activeTrack?.getSettings()?.deviceId;
          if (activeId) setActiveDeviceId(activeId);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Camera access was denied. Enable camera permissions to enter the Duo booth.';
        setCameraError(message);
      });

    return () => {
      cancelled = true;
    };
  }, [hasRoom, requestedDeviceId, cameraAttempt, attachLocalStream]);

  // Disable local video track outside lobby/shooting so camera isn't streamed unnecessarily while voice chat stays live
  const needsCameraVideo = room?.phase === 'lobby' || room?.phase === 'shooting';
  useEffect(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    for (const track of stream.getVideoTracks()) {
      track.enabled = Boolean(needsCameraVideo);
    }
  }, [needsCameraVideo, localStream]);

  // Play remote partner audio during selecting & editing phases (when no remote <video> is mounted)
  const playHiddenRemoteAudio =
    Boolean(remoteStream) &&
    (room?.phase === 'selecting' || room?.phase === 'editing');
  useEffect(() => {
    const audioEl = remoteAudioRef.current;
    if (!audioEl) return;
    if (playHiddenRemoteAudio && remoteStream) {
      if (audioEl.srcObject !== remoteStream) {
        audioEl.srcObject = remoteStream;
      }
      audioEl.play().catch(() => {});
    } else if (audioEl.srcObject) {
      audioEl.srcObject = null;
    }
  }, [playHiddenRemoteAudio, remoteStream, room?.phase]);

  // Clean up media stream and profile debounce on unmount
  useEffect(() => {
    return () => {
      if (profileSyncTimerRef.current !== null) {
        window.clearTimeout(profileSyncTimerRef.current);
        profileSyncTimerRef.current = null;
      }
      attachLocalStream(null);
      if (localStreamRef.current) {
        stopMediaStream(localStreamRef.current);
        localStreamRef.current = null;
      }
    };
  }, [attachLocalStream]);

  // Lazy-load AI background segmenter & AR FaceLandmarker only when enabled in lobby/shooting
  const needSegmenter = Boolean(
    room &&
      (room.phase === 'lobby' || room.phase === 'shooting') &&
      room.settings.useAiBg &&
      room.settings.splitScene !== 'none'
  );
  const needFaceLandmarker = Boolean(
    room &&
      (room.phase === 'lobby' || room.phase === 'shooting') &&
      faceProp !== 'none'
  );
  const {
    segmenter,
    segmenterStatus,
    faceLandmarker,
    faceLandmarkerStatus,
  } = useMediaPipeHandles(needSegmenter, needFaceLandmarker);

  // Sync booth style's default filter & frame theme into shared editor when style changes
  const handleUpdateSettings = useCallback(
    (partial: Partial<BoothSettings>) => {
      updateSettings(partial);
      if (partial.style) {
        const def = getBoothStyleById(partial.style);
        sendEditorPatch({ type: 'set-filter', filter: def.filter });
        sendEditorPatch({ type: 'set-frame', frameTheme: def.frameTheme });
      }
    },
    [updateSettings, sendEditorPatch]
  );

  const handleDuoSubmitFrame = useCallback(
    (shotIndex: number, dataUrl: string, liveFrames?: string[]) => {
      void submitFrame(shotIndex, dataUrl, liveFrames);
    },
    [submitFrame]
  );

  const requiredCount = useMemo(
    () => (room ? getRequiredShotCount(room.settings.layout) : 4),
    [room]
  );

  // Loading / creating room state
  if (initializingRoom && !room && !error) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center px-4 pt-28 pb-16">
        <BezelCard
          variant="light"
          radius="2xl"
          role="status"
          aria-live="polite"
          className="w-full max-w-md"
          innerClassName="flex flex-col items-center gap-4 px-8 py-10 text-center"
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-subtle">
            <KomaEmblem size={36} />
          </div>
          <CircleNotch
            size={20}
            weight="light"
            className="animate-spin text-accent-fg"
            aria-hidden="true"
          />
          <Eyebrow>Duo Booth Sync</Eyebrow>
          <p className="font-display text-2xl font-semibold tracking-tight text-ink">
            {rawCode.toLowerCase() === 'new'
              ? 'Opening a fresh Duo booth…'
              : `Joining room ${rawCode.toUpperCase()}…`}
          </p>
          <p className="font-mono text-xs text-muted">
            Syncing clocks &amp; preparing split-screen stage
          </p>
        </BezelCard>
      </div>
    );
  }

  // Error / room not found / room full fallback
  if (!room) {
    const pathMatch = pathname?.match(/^\/room\/([^/?#]+)/i);
    const requestedCode = (pathMatch?.[1] ?? rawCode).trim().toUpperCase();
    const isNotFound =
      requestedCode.length > 0 &&
      requestedCode !== 'NEW' &&
      (!error || error.includes('Room not found'));

    return (
      <div className="flex min-h-[100dvh] items-center justify-center px-4 pt-[calc(6rem+env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
        <Reveal className="w-full max-w-md">
          <BezelCard
            variant="light"
            radius="2xl"
            innerClassName="flex flex-col items-center gap-5 px-6 py-8 text-center sm:px-8 sm:py-10"
          >
            <div className="flex h-13 w-13 items-center justify-center rounded-full border border-accent/25 bg-accent/12 text-accent-fg">
              <WarningCircle size={26} weight="light" />
            </div>
            <div className="space-y-2">
              <Eyebrow>Duo Room Unavailable</Eyebrow>
              <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight text-ink">
                Couldn’t enter Duo room
              </h1>
              <p className="text-sm leading-relaxed text-muted">
                {isNotFound
                  ? `Room ${requestedCode} wasn’t found. It may have expired after inactivity, been closed by the host, or have a typo.`
                  : error ||
                    'This room code may have expired or already has two partners inside.'}
              </p>
            </div>
            <div className="flex w-full justify-center pt-1">
              <JoinRoomForm />
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
              <IslandLink
                href="/room/new"
                variant="coral"
                size="md"
                leadingIcon={<Users size={16} weight="light" />}
                icon={<ArrowUpRight size={15} weight="light" />}
              >
                Create New Duo Room
              </IslandLink>
              <IslandLink
                href="/"
                variant="light"
                size="md"
                leadingIcon={<ArrowLeft size={15} weight="light" />}
              >
                Back to Studio
              </IslandLink>
            </div>
          </BezelCard>
        </Reveal>
      </div>
    );
  }

  // ── PHASE: LOBBY ────────────────────────────────────────────────────────────
  if (room.phase === 'lobby') {
    return (
      <BoothLobby
        mode="duo"
        settings={room.settings}
        onUpdateSettings={handleUpdateSettings}
        localStream={localStream}
        cameraError={cameraError}
        devices={devices}
        selectedDeviceId={requestedDeviceId ?? activeDeviceId}
        onSelectDevice={(id) => setRequestedDeviceId(id)}
        onRetryCamera={() => setCameraAttempt((n) => n + 1)}
        mirror={mirror}
        onToggleMirror={handleToggleMirror}
        segmenter={segmenter}
        segmenterStatus={segmenterStatus}
        userName={profile.name}
        userCity={profile.city}
        onUpdateProfile={handleUpdateProfile}
        faceProp={faceProp}
        onSelectFaceProp={setFaceProp}
        faceLandmarker={faceLandmarker}
        faceLandmarkerStatus={faceLandmarkerStatus}
        roomCode={room.code}
        connected={connected}
        me={me}
        partner={partner}
        remoteStream={remoteStream}
        micEnabled={micEnabled}
        onToggleMic={toggleMic}
        onSwapSeats={swapSeats}
        onToggleReady={handleToggleReady}
      />
    );
  }

  // ── PHASE: SHOOTING ─────────────────────────────────────────────────────────
  if (room.phase === 'shooting') {
    return (
      <CaptureStage
        mode="duo"
        settings={room.settings}
        filterId={room.editor.filter}
        localStream={localStream}
        remoteStream={remoteStream}
        mirror={mirror}
        segmenter={segmenter}
        faceProp={faceProp}
        faceLandmarker={faceLandmarker}
        me={me}
        partner={partner}
        clockOffsetMs={clockOffsetMs}
        countdownPlan={countdownPlan}
        duoShots={room.shots}
        micEnabled={micEnabled}
        onToggleMic={toggleMic}
        reactions={reactions}
        messages={messages}
        onSendReaction={(emoji) => sendReaction(emoji)}
        onSendChat={sendChat}
        onDuoSubmitFrame={handleDuoSubmitFrame}
        onCancel={() => setPhase('lobby')}
      />
    );
  }

  // ── PHASE: SELECTING & EDITING (shared hidden <audio> never unmounts between phases) ──
  return (
    <div>
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {room.phase === 'selecting' ? (
        <ShotSelector
          shots={room.shots}
          selectedIndices={room.selectedIndices}
          requiredCount={requiredCount}
          mode="duo"
          filterId={room.editor.filter}
          onToggleShot={toggleSelection}
          onConfirm={confirmSelection}
          onRetake={() => setPhase('lobby')}
        />
      ) : (
        <>
          {/* Compact centered Duo co-editing status bar */}
          <div className="relative z-10 px-4 pt-[calc(5rem+env(safe-area-inset-top))] sm:px-6 sm:pt-[calc(6rem+env(safe-area-inset-top))]">
            <div className="mx-auto flex max-w-6xl justify-center">
              <BezelCard
                variant="cream"
                radius="xl"
                className="w-full max-w-2xl"
                innerClassName="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="rounded-full border border-line bg-surface px-3 py-0.5 font-mono font-semibold tracking-[0.22em] text-ink">
                    {room.code}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-muted">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        partner?.connected ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                    />
                    <span>
                      {partner?.connected
                        ? `Co-editing live with ${partner.name}${partner.city ? ` · ${partner.city}` : ''}`
                        : 'Partner disconnected. Changes still save locally'}
                    </span>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={toggleMic}
                  aria-pressed={micEnabled}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium whitespace-nowrap transition-[transform,background-color,color] duration-300 ease-spring active:scale-[0.98] ${
                    micEnabled
                      ? 'border-ink bg-ink text-canvas'
                      : 'border-line-strong bg-surface text-muted hover:bg-subtle hover:text-ink'
                  }`}
                >
                  {micEnabled ? (
                    <Microphone
                      size={13}
                      weight="light"
                      className="text-[#F25C4B] dark:text-accent"
                    />
                  ) : (
                    <MicrophoneSlash size={13} weight="light" />
                  )}
                  <span>{micEnabled ? 'Mic On' : 'Mic Off'}</span>
                </button>
              </BezelCard>
            </div>
          </div>

          <StripEditor
            editor={room.editor}
            shots={room.shots}
            selectedIndices={room.selectedIndices}
            mode="duo"
            boothStyle={room.settings.style}
            partnerCursor={partnerCursor}
            onPatch={sendEditorPatch}
            onCursorMove={sendCursor}
            onRetake={() => setPhase('lobby')}
            onBackToSelect={
              room.shots.length > requiredCount
                ? () => setPhase('selecting')
                : undefined
            }
          />
        </>
      )}
    </div>
  );
}

export default function DuoRoomPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[100dvh] items-center justify-center px-4 pt-28 pb-16">
          <BezelCard
            variant="light"
            radius="2xl"
            className="w-full max-w-xs"
            innerClassName="flex flex-col items-center gap-3 px-6 py-8 text-center"
          >
            <KomaEmblem size={36} />
            <CircleNotch
              size={20}
              weight="light"
              className="animate-spin text-accent-fg"
              aria-hidden="true"
            />
            <span className="font-mono text-[11px] tracking-[0.2em] text-muted uppercase">
              Connecting Booth…
            </span>
          </BezelCard>
        </div>
      }
    >
      <DuoRoomInner />
    </Suspense>
  );
}
