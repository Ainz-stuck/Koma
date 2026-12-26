'use client';

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpRight,
  CircleNotch,
  Microphone,
  MicrophoneSlash,
  Users,
  WarningCircle,
} from '@phosphor-icons/react';
import { BoothLobby } from '@/components/booth/BoothLobby';
import { CaptureStage } from '@/components/booth/CaptureStage';
import { ShotSelector } from '@/components/booth/ShotSelector';
import { StripEditor } from '@/components/editor/StripEditor';
import {
  BezelCard,
  Eyebrow,
  IslandLink,
  Reveal,
} from '@/components/ui/StudioPrimitives';
import { useDuoRoom } from '@/hooks/useDuoRoom';
import {
  listVideoDevices,
  startCameraStream,
  stopMediaStream,
} from '@/lib/camera';
import {
  createFaceLandmarker,
  type FaceLandmarkerHandle,
} from '@/lib/faceProps';
import { BOOTH_STYLES, getBoothStyleById } from '@/lib/presets';
import {
  readUserProfile,
  writeUserProfile,
  type UserProfile,
} from '@/lib/profile';
import {
  createSelfieSegmenter,
  type SelfieSegmenterHandle,
} from '@/lib/segmentation';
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
  const searchParams = useSearchParams();
  const router = useRouter();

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

  // Camera state (separate user-selected device from auto-detected active device to avoid double-start)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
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

  // Lazy AI background segmenter
  const [segmenter, setSegmenter] = useState<SelfieSegmenterHandle | null>(
    null
  );
  const segmenterRef = useRef<SelfieSegmenterHandle | null>(null);
  const [segmenterStatus, setSegmenterStatus] = useState<
    'idle' | 'loading' | 'ready' | 'unavailable'
  >('idle');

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

  const handleToggleReady = useCallback(
    (ready: boolean) => {
      flushProfileSync();
      setReady(ready);
    },
    [flushProfileSync, setReady]
  );

  // Local per-person AR Face Prop landmarker
  const [faceProp, setFaceProp] = useState<FacePropId>('none');
  const [faceLandmarker, setFaceLandmarker] =
    useState<FaceLandmarkerHandle | null>(null);
  const faceLandmarkerRef = useRef<FaceLandmarkerHandle | null>(null);
  const [faceLandmarkerStatus, setFaceLandmarkerStatus] = useState<
    'idle' | 'loading' | 'ready' | 'unavailable'
  >('idle');

  // Create or Join Duo Room on mount / code change once socket is connected
  useEffect(() => {
    if (!rawCode) return;
    const normalized = rawCode.trim().toUpperCase();
    const isNew = normalized === 'NEW';

    // Already in this room (e.g. right after router.replace('/room/XXXXX'))
    if (!isNew && room?.code === normalized) {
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
            initKeyRef.current = `${created.code}:`;
            router.replace(`/room/${created.code}`);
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
          if (!joined) {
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
    room?.code,
    createRoom,
    joinRoom,
    router,
    sendEditorPatch,
  ]);

  // Start local camera + optional mic (gracefully falls back to video-only)
  useEffect(() => {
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
  }, [requestedDeviceId, cameraAttempt, attachLocalStream]);

  // Clean up media stream, profile debounce, segmenter & face landmarker on unmount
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
      if (segmenterRef.current) {
        segmenterRef.current.close();
        segmenterRef.current = null;
      }
      if (faceLandmarkerRef.current) {
        faceLandmarkerRef.current.close();
        faceLandmarkerRef.current = null;
      }
    };
  }, [attachLocalStream]);

  // Lazy-load AI background segmenter only when enabled in lobby/shooting
  const needSegmenter = Boolean(
    room &&
      (room.phase === 'lobby' || room.phase === 'shooting') &&
      room.settings.useAiBg &&
      room.settings.splitScene !== 'none'
  );

  useEffect(() => {
    if (!needSegmenter) return;
    if (segmenterRef.current) {
      setSegmenterStatus('ready');
      return;
    }

    let cancelled = false;
    setSegmenterStatus('loading');

    createSelfieSegmenter()
      .then((handle) => {
        if (cancelled) {
          handle?.close();
          return;
        }
        if (handle) {
          segmenterRef.current = handle;
          setSegmenter(handle);
          setSegmenterStatus('ready');
        } else {
          setSegmenterStatus('unavailable');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSegmenterStatus('unavailable');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [needSegmenter]);

  // Lazy-load AR FaceLandmarker only when an AR prop is selected in lobby/shooting
  const needFaceLandmarker = Boolean(
    room &&
      (room.phase === 'lobby' || room.phase === 'shooting') &&
      faceProp !== 'none'
  );

  useEffect(() => {
    if (!needFaceLandmarker) return;
    if (faceLandmarkerRef.current) {
      setFaceLandmarkerStatus('ready');
      return;
    }

    let cancelled = false;
    setFaceLandmarkerStatus('loading');

    createFaceLandmarker()
      .then((handle) => {
        if (cancelled) {
          handle?.close();
          return;
        }
        if (handle) {
          faceLandmarkerRef.current = handle;
          setFaceLandmarker(handle);
          setFaceLandmarkerStatus('ready');
        } else {
          setFaceLandmarkerStatus('unavailable');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFaceLandmarkerStatus('unavailable');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [needFaceLandmarker]);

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
          className="w-full max-w-md"
          innerClassName="flex flex-col items-center gap-4 px-8 py-10 text-center"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-cream ring-1 ring-ink/[0.08]">
            <CircleNotch
              size={24}
              weight="light"
              className="animate-spin text-coral"
            />
          </div>
          <Eyebrow dot>Duo Booth Sync</Eyebrow>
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
    return (
      <div className="flex min-h-[100dvh] items-center justify-center px-4 pt-28 pb-16">
        <Reveal className="w-full max-w-md">
          <BezelCard
            variant="light"
            radius="2xl"
            innerClassName="flex flex-col items-center gap-5 px-8 py-10 text-center"
          >
            <div className="flex h-13 w-13 items-center justify-center rounded-full bg-coral/[0.12] text-coral ring-1 ring-coral/25">
              <WarningCircle size={26} weight="light" />
            </div>
            <div className="space-y-2">
              <Eyebrow>Duo Room Unavailable</Eyebrow>
              <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight text-ink">
                Couldn’t enter Duo room
              </h1>
              <p className="text-sm leading-relaxed text-muted">
                {error ||
                  'This room code may have expired or already has two partners inside.'}
              </p>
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
                href="/?home=1"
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
        onToggleMirror={() => setMirror((m) => !m)}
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

  // ── PHASE: SELECTING (6-Pick-4 Contact Sheet) ───────────────────────────────
  if (room.phase === 'selecting') {
    return (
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
    );
  }

  // ── PHASE: EDITING (Live Collaborative StripEditor) ─────────────────────────
  return (
    <div>
      {/* Compact centered Double-Bezel Duo co-editing status pill */}
      <div className="relative z-10 -mb-16 px-4 pt-24 sm:px-6">
        <div className="mx-auto flex max-w-6xl justify-center">
          <BezelCard
            variant="cream"
            radius="xl"
            className="w-full max-w-2xl"
            innerClassName="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-full bg-ivory px-3 py-0.5 font-mono font-semibold tracking-[0.22em] text-ink ring-1 ring-ink/[0.08]">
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
                    : 'Partner disconnected — changes still save locally'}
                </span>
              </span>
            </div>

            <button
              type="button"
              onClick={toggleMic}
              aria-pressed={micEnabled}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium ring-1 transition-[transform,background-color,color] duration-300 ease-spring active:scale-[0.98] ${
                micEnabled
                  ? 'bg-ink text-ivory ring-ink'
                  : 'bg-ivory text-muted ring-ink/[0.09] hover:text-ink'
              }`}
            >
              {micEnabled ? (
                <Microphone size={13} weight="light" className="text-coral" />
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
            <CircleNotch
              size={24}
              weight="light"
              className="animate-spin text-coral"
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
