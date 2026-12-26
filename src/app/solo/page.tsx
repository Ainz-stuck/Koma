'use client';

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpRight,
  Camera,
  CircleNotch,
  FilmStrip,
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
import {
  listVideoDevices,
  startCameraStream,
  stopMediaStream,
} from '@/lib/camera';
import {
  createFaceLandmarker,
  type FaceLandmarkerHandle,
} from '@/lib/faceProps';
import { getStrip } from '@/lib/galleryDb';
import { BOOTH_STYLES, getBoothStyleById } from '@/lib/presets';
import {
  buildAutoDateline,
  buildAutoStripTitle,
  readUserProfile,
  writeUserProfile,
  type UserProfile,
} from '@/lib/profile';
import {
  createSelfieSegmenter,
  type SelfieSegmenterHandle,
} from '@/lib/segmentation';
import {
  applyEditorPatch,
  createDefaultBoothSettings,
  createDefaultEditorState,
  getRequiredShotCount,
  type BoothSettings,
  type BoothStyleId,
  type CapturedShot,
  type EditorPatch,
  type EditorState,
  type FacePropId,
  type RoomPhase,
} from '@/types/booth';

const VALID_STYLES = new Set<BoothStyleId>(BOOTH_STYLES.map((s) => s.id));

function parseStyleParam(raw: string | null): BoothStyleId {
  if (raw && VALID_STYLES.has(raw as BoothStyleId)) {
    return raw as BoothStyleId;
  }
  return 'classic';
}

function SoloBoothInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const styleParam = searchParams.get('style');
  const modeParam = searchParams.get('mode');
  const editIdParam = searchParams.get('edit');

  const initialStyle = parseStyleParam(styleParam);
  const initialStyleDef = getBoothStyleById(initialStyle);
  const initialUploadMode = modeParam === 'upload' || initialStyle === 'upload';

  const [phase, setPhase] = useState<RoomPhase>(
    editIdParam ? 'editing' : initialUploadMode ? 'shooting' : 'lobby'
  );
  const [uploadMode, setUploadMode] = useState<boolean>(initialUploadMode);
  const [editorMode, setEditorMode] = useState<'solo' | 'duo' | 'upload'>(
    initialUploadMode ? 'upload' : 'solo'
  );

  const [settings, setSettings] = useState<BoothSettings>(() =>
    createDefaultBoothSettings({
      style: initialStyle,
      splitScene: initialStyleDef.splitScene,
      posePrompts: initialStyleDef.posePrompts,
    })
  );

  const [editor, setEditor] = useState<EditorState>(() =>
    createDefaultEditorState({
      layout: 'strip-1x4',
      filter: initialStyleDef.filter,
      frameTheme: initialStyleDef.frameTheme,
    })
  );

  const [shots, setShots] = useState<CapturedShot[]>([]);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);

  // Saved strip hydration state (for ?edit=<id>)
  const [activeRecordId, setActiveRecordId] = useState<string | undefined>(
    editIdParam ?? undefined
  );
  const [loadingSaved, setLoadingSaved] = useState<boolean>(
    Boolean(editIdParam)
  );
  const [savedNotFound, setSavedNotFound] = useState<boolean>(false);

  // Local camera state (separate user-selected device from auto-detected active device to avoid double-start)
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

  // Local Name & City identity (hydrated from localStorage on client)
  const [profile, setProfile] = useState<UserProfile>({ name: '', city: '' });

  useEffect(() => {
    setProfile(readUserProfile());
  }, []);

  const handleUpdateProfile = useCallback(
    (next: { name: string; city: string }) => {
      setProfile(next);
      writeUserProfile(next);
    },
    []
  );

  // Lazy AR Face Prop landmarker
  const [faceProp, setFaceProp] = useState<FacePropId>('none');
  const [faceLandmarker, setFaceLandmarker] =
    useState<FaceLandmarkerHandle | null>(null);
  const faceLandmarkerRef = useRef<FaceLandmarkerHandle | null>(null);
  const [faceLandmarkerStatus, setFaceLandmarkerStatus] = useState<
    'idle' | 'loading' | 'ready' | 'unavailable'
  >('idle');

  // Hydrate saved strip when ?edit=<id> is provided
  useEffect(() => {
    if (!editIdParam) {
      setActiveRecordId(undefined);
      setLoadingSaved(false);
      setSavedNotFound(false);
      return;
    }

    let cancelled = false;
    setActiveRecordId(editIdParam);
    setLoadingSaved(true);
    setSavedNotFound(false);

    getStrip(editIdParam)
      .then((record) => {
        if (cancelled) return;
        if (!record) {
          setSavedNotFound(true);
          setLoadingSaved(false);
          return;
        }
        setShots(record.shots);
        setSelectedIndices(record.selectedIndices);
        setEditor(record.editor);
        setEditorMode(record.mode);
        setSettings((prev) => ({
          ...prev,
          style: record.boothStyle,
          layout: record.editor.layout,
        }));
        setUploadMode(record.mode === 'upload');
        setPhase('editing');
        setLoadingSaved(false);
      })
      .catch(() => {
        if (!cancelled) {
          setSavedNotFound(true);
          setLoadingSaved(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [editIdParam]);

  // Camera lifecycle: active only during camera lobby & shooting
  const needCamera =
    !loadingSaved &&
    !savedNotFound &&
    !uploadMode &&
    (phase === 'lobby' || phase === 'shooting');

  useEffect(() => {
    if (!needCamera) {
      if (localStreamRef.current) {
        stopMediaStream(localStreamRef.current);
        localStreamRef.current = null;
        setLocalStream(null);
      }
      return;
    }

    let cancelled = false;
    setCameraError(null);

    startCameraStream({ deviceId: requestedDeviceId, audio: false })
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
            : 'Camera access was denied. Check browser permissions or upload photos instead.';
        setCameraError(message);
      });

    return () => {
      cancelled = true;
    };
  }, [needCamera, requestedDeviceId, cameraAttempt]);

  // Ensure camera, segmenter & face landmarker are fully torn down on unmount
  useEffect(() => {
    return () => {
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
  }, []);

  // Lazy-load MediaPipe SelfieSegmenter only when AI bg is enabled
  const needSegmenter =
    needCamera && settings.useAiBg && settings.splitScene !== 'none';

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

  // Lazy-load MediaPipe FaceLandmarker only when an AR face prop is selected
  const needFaceLandmarker = needCamera && faceProp !== 'none';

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

  const handleUpdateSettings = useCallback((partial: Partial<BoothSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));

    if (partial.style) {
      const def = getBoothStyleById(partial.style);
      setEditor((prev) => ({
        ...prev,
        filter: def.filter,
        frameTheme: def.frameTheme,
      }));
    }
    if (partial.layout) {
      setEditor((prev) => ({ ...prev, layout: partial.layout! }));
    }
  }, []);

  const handleSoloCaptureComplete = useCallback(
    (capturedShots: CapturedShot[]) => {
      setShots(capturedShots);
      const required = getRequiredShotCount(settings.layout);

      setEditor((prev) => {
        const nextTitle =
          prev.title === 'KOMA STUDIO' && profile.name.trim()
            ? buildAutoStripTitle([{ name: profile.name }])
            : prev.title;
        const autoDateline = buildAutoDateline([{ city: profile.city }]);
        const nextDateline =
          !prev.pressDateline && autoDateline
            ? autoDateline
            : prev.pressDateline;
        if (nextTitle === prev.title && nextDateline === prev.pressDateline) {
          return prev;
        }
        return {
          ...prev,
          title: nextTitle,
          ...(nextDateline ? { pressDateline: nextDateline } : {}),
        };
      });

      if (uploadMode) {
        setEditorMode('upload');
        if (capturedShots.length > required) {
          setSelectedIndices([]);
          setPhase('selecting');
        } else {
          setSelectedIndices(capturedShots.map((s) => s.index));
          setPhase('editing');
        }
        return;
      }

      setEditorMode('solo');
      if (
        settings.captureMode === '6-pick-4' &&
        capturedShots.length > required
      ) {
        setSelectedIndices([]);
        setPhase('selecting');
      } else {
        setSelectedIndices(
          capturedShots.slice(0, required).map((s) => s.index)
        );
        setPhase('editing');
      }
    },
    [
      settings.captureMode,
      settings.layout,
      uploadMode,
      profile.name,
      profile.city,
    ]
  );

  const handleToggleShot = useCallback(
    (shotIndex: number) => {
      const maxAllowed = Math.min(
        getRequiredShotCount(settings.layout),
        shots.length
      );
      setSelectedIndices((prev) => {
        if (prev.includes(shotIndex)) {
          return prev.filter((idx) => idx !== shotIndex);
        }
        if (prev.length >= maxAllowed) return prev;
        return [...prev, shotIndex];
      });
    },
    [settings.layout, shots.length]
  );

  const handleEditorPatch = useCallback((patch: EditorPatch) => {
    setEditor((prev) => applyEditorPatch(prev, patch));
    if (patch.type === 'set-layout') {
      setSettings((prev) => ({ ...prev, layout: patch.layout }));
    }
  }, []);

  const handleRetake = useCallback(() => {
    setShots([]);
    setSelectedIndices([]);
    setActiveRecordId(undefined);
    if (editIdParam) {
      router.replace('/solo');
    }
    if (uploadMode) {
      setPhase('shooting');
    } else {
      setPhase('lobby');
    }
  }, [uploadMode, editIdParam, router]);

  const requiredCount = useMemo(
    () => getRequiredShotCount(settings.layout),
    [settings.layout]
  );

  if (loadingSaved) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center px-4 pt-28 pb-16">
        <BezelCard
          variant="light"
          radius="2xl"
          className="w-full max-w-sm"
          innerClassName="flex flex-col items-center gap-4 px-8 py-10 text-center"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-cream ring-1 ring-ink/[0.08]">
            <CircleNotch
              size={24}
              weight="light"
              className="animate-spin text-coral"
            />
          </div>
          <Eyebrow>Local Film Roll</Eyebrow>
          <p className="font-display text-xl font-semibold tracking-tight text-ink">
            Loading strip from your Film Roll…
          </p>
        </BezelCard>
      </div>
    );
  }

  if (savedNotFound) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center px-4 pt-28 pb-16">
        <Reveal className="w-full max-w-md">
          <BezelCard
            variant="light"
            radius="2xl"
            innerClassName="flex flex-col items-center gap-5 px-8 py-10 text-center"
          >
            <div className="flex h-13 w-13 items-center justify-center rounded-full bg-cream ring-1 ring-ink/[0.08]">
              <FilmStrip size={24} weight="light" className="text-brass" />
            </div>
            <div className="space-y-2">
              <Eyebrow>Local Film Roll</Eyebrow>
              <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight text-ink">
                Strip not found on this device
              </h1>
              <p className="text-sm leading-relaxed text-muted">
                Saved strips live locally in your browser Film Roll and may have
                been deleted or saved on another device.
              </p>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
              <IslandLink
                href="/solo"
                variant="coral"
                size="md"
                leadingIcon={<Camera size={16} weight="light" />}
                icon={<ArrowUpRight size={15} weight="light" />}
              >
                Open Solo Booth
              </IslandLink>
              <IslandLink
                href="/gallery"
                variant="light"
                size="md"
                leadingIcon={<ArrowLeft size={15} weight="light" />}
              >
                Film Roll
              </IslandLink>
            </div>
          </BezelCard>
        </Reveal>
      </div>
    );
  }

  if (phase === 'lobby') {
    return (
      <BoothLobby
        mode="solo"
        settings={settings}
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
        onStartSolo={() => {
          setUploadMode(false);
          setPhase('shooting');
        }}
        onSwitchToUpload={() => {
          setUploadMode(true);
          setPhase('shooting');
        }}
      />
    );
  }

  if (phase === 'shooting') {
    return (
      <CaptureStage
        mode="solo"
        uploadMode={uploadMode}
        settings={settings}
        filterId={editor.filter}
        localStream={localStream}
        mirror={mirror}
        segmenter={segmenter}
        faceProp={faceProp}
        faceLandmarker={faceLandmarker}
        onSoloComplete={handleSoloCaptureComplete}
        onCancel={() => {
          setUploadMode(false);
          setPhase('lobby');
        }}
      />
    );
  }

  if (phase === 'selecting') {
    return (
      <ShotSelector
        shots={shots}
        selectedIndices={selectedIndices}
        requiredCount={requiredCount}
        mode="solo"
        filterId={editor.filter}
        onToggleShot={handleToggleShot}
        onConfirm={() => setPhase('editing')}
        onRetake={handleRetake}
      />
    );
  }

  return (
    <StripEditor
      editor={editor}
      shots={shots}
      selectedIndices={selectedIndices}
      mode={editorMode}
      boothStyle={settings.style}
      initialRecordId={activeRecordId}
      onPatch={handleEditorPatch}
      onRetake={handleRetake}
      onBackToSelect={
        shots.length > requiredCount ? () => setPhase('selecting') : undefined
      }
    />
  );
}

export default function SoloPage() {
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
              Opening Studio…
            </span>
          </BezelCard>
        </div>
      }
    >
      <SoloBoothInner />
    </Suspense>
  );
}
