'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChatCircle,
  Check,
  CircleNotch,
  Images,
  Microphone,
  MicrophoneSlash,
  PaperPlaneTilt,
  Sparkle,
  Trash,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import {
  BezelCard,
  Eyebrow,
  IslandButton,
  Reveal,
} from '@/components/ui/StudioPrimitives';
import {
  captureFrameDataUrl,
  drawSourceCover,
  PreShutterBuffer,
} from '@/lib/camera';
import {
  drawFaceProp,
  getPoseGuideById,
  getPoseGuideMarkup,
  type FaceLandmarkerHandle,
} from '@/lib/faceProps';
import {
  getBoothStyleById,
  getFilterById,
  getSplitSceneById,
  pickPosePrompts,
} from '@/lib/presets';
import {
  renderSegmentedScene,
  type SelfieSegmenterHandle,
} from '@/lib/segmentation';
import {
  playCountdownTick,
  playPhotoDrop,
  playReactionChime,
  playShutter,
} from '@/lib/sound';
import {
  getRequiredShotCount,
  type BoothSettings,
  type CapturedShot,
  type ChatMessage,
  type CountdownPlan,
  type FacePropId,
  type FilterId,
  type Participant,
  type ReactionEvent,
} from '@/types/booth';

export type { CountdownPlan };

export interface CaptureStageProps {
  mode: 'solo' | 'duo';
  uploadMode?: boolean;
  settings: BoothSettings;
  filterId?: FilterId;
  localStream?: MediaStream | null;
  remoteStream?: MediaStream | null;
  mirror?: boolean;
  segmenter?: SelfieSegmenterHandle | null;
  faceProp?: FacePropId;
  faceLandmarker?: FaceLandmarkerHandle | null;
  // Duo state & handlers
  me?: Participant | null;
  partner?: Participant | null;
  clockOffsetMs?: number;
  countdownPlan?: CountdownPlan | null;
  duoShots?: CapturedShot[];
  micEnabled?: boolean;
  onToggleMic?: () => void;
  reactions?: ReactionEvent[];
  messages?: ChatMessage[];
  onSendReaction?: (emoji: string) => void;
  onSendChat?: (text: string) => void;
  // Capture lifecycle
  onDuoSubmitFrame?: (
    shotIndex: number,
    dataUrl: string,
    liveFrames?: string[]
  ) => void;
  onSoloComplete?: (shots: CapturedShot[]) => void;
  onCancel: () => void;
}

const QUICK_REACTIONS = ['❤️', '😂', '🔥', '✨', '😘', '📸'] as const;

async function fileToResizedJpegDataUrl(
  file: File,
  maxEdge = 1400
): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unsupported image format'));
    el.src = rawUrl;
  });

  const scale = Math.min(
    1,
    maxEdge / Math.max(img.naturalWidth, img.naturalHeight, 1)
  );
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawUrl;
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.9);
}

export function CaptureStage(props: CaptureStageProps) {
  if (props.uploadMode) {
    return (
      <UploadStage
        settings={props.settings}
        onComplete={(shots) => props.onSoloComplete?.(shots)}
        onCancel={props.onCancel}
      />
    );
  }
  return <CameraCaptureStage {...props} />;
}

// ─── UPLOAD MODE STAGE (ESPRESSO DARKROOM) ────────────────────────────────────

function UploadStage({
  settings,
  onComplete,
  onCancel,
}: {
  settings: BoothSettings;
  onComplete: (shots: CapturedShot[]) => void;
  onCancel: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploads, setUploads] = useState<Array<{ id: string; dataUrl: string }>>(
    []
  );
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const requiredCount = getRequiredShotCount(settings.layout);

  const ingestFiles = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) =>
      f.type.startsWith('image/')
    );
    if (files.length === 0) {
      setUploadError('Please pick image files (JPG, PNG, WebP, or HEIC).');
      return;
    }

    setUploadError(null);
    setProcessing(true);
    try {
      const converted: Array<{ id: string; dataUrl: string }> = [];
      for (const file of files.slice(0, 6)) {
        const dataUrl = await fileToResizedJpegDataUrl(file);
        converted.push({
          id: `upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          dataUrl,
        });
      }
      setUploads((prev) => [...prev, ...converted].slice(0, 6));
    } catch {
      setUploadError('One or more images could not be decoded.');
    } finally {
      setProcessing(false);
    }
  }, []);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void ingestFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void ingestFiles(e.dataTransfer.files);
    }
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    setUploads((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removeItem = (id: string) => {
    setUploads((prev) => prev.filter((item) => item.id !== id));
  };

  const handleContinue = () => {
    if (uploads.length === 0) return;
    playPhotoDrop();
    const now = Date.now();
    const shots: CapturedShot[] = uploads.map((item, idx) => ({
      id: item.id,
      index: idx,
      dataUrl: item.dataUrl,
      createdAt: now + idx,
    }));
    onComplete(shots);
  };

  return (
    <div className="min-h-[100dvh] bg-darkroom px-4 pt-24 pb-10 text-ivory sm:px-6 sm:pb-16">
      <div className="mx-auto max-w-4xl">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <Eyebrow tone="dark" dot>
                Upload &amp; Craft Studio
              </Eyebrow>
              <h1 className="mt-3 font-display text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">
                Drop 1–6 favorite photos
              </h1>
              <p className="mt-2 max-w-xl text-sm text-ivory/65">
                Reorder your frames below, then decorate with Life4Cuts borders,
                film filters, stickers &amp; ink.
              </p>
            </div>

            <IslandButton
              variant="dark"
              size="sm"
              onClick={onCancel}
              leadingIcon={<ArrowLeft size={14} weight="light" />}
            >
              Back to Camera
            </IslandButton>
          </div>
        </Reveal>

        {/* Double-Bezel Darkroom Dropzone */}
        <Reveal delayMs={60}>
          <BezelCard variant="dark" radius="2xl" className="mt-8">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`relative flex cursor-pointer flex-col items-center justify-center rounded-[calc(2rem-0.375rem)] border border-dashed px-6 py-11 text-center transition-[background-color,border-color] duration-500 ease-spring focus-visible:ring-2 focus-visible:ring-coral/50 focus-visible:outline-none ${
                dragging
                  ? 'border-coral bg-coral/12'
                  : 'border-ivory/[0.16] bg-ivory/[0.02] hover:border-brass/55 hover:bg-ivory/[0.04]'
              }`}
            >
              {/* Champagne brass viewfinder corner reticles */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-4"
              >
                <span className="absolute top-0 left-0 h-3.5 w-3.5 border-t border-l border-brass/50" />
                <span className="absolute top-0 right-0 h-3.5 w-3.5 border-t border-r border-brass/50" />
                <span className="absolute bottom-0 left-0 h-3.5 w-3.5 border-b border-l border-brass/50" />
                <span className="absolute right-0 bottom-0 h-3.5 w-3.5 border-r border-b border-brass/50" />
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="flex h-13 w-13 items-center justify-center rounded-full bg-ivory/[0.07] text-brass ring-1 ring-ivory/[0.12]">
                {processing ? (
                  <CircleNotch
                    size={24}
                    weight="light"
                    className="animate-spin"
                  />
                ) : (
                  <UploadSimple size={24} weight="light" />
                )}
              </div>
              <p className="mt-4 font-display text-lg font-medium text-ivory">
                {processing
                  ? 'Preparing crisp studio frames…'
                  : 'Click to browse or drag & drop photos here'}
              </p>
              <p className="mt-1.5 font-mono text-xs tracking-[0.08em] text-ivory/55">
                {uploads.length} / 6 loaded · Recommended: {requiredCount} for
                your selected layout
              </p>
            </div>
          </BezelCard>
        </Reveal>

        {uploadError && (
          <p className="mt-3 font-mono text-xs text-coral" role="alert">
            {uploadError}
          </p>
        )}

        {/* Uploaded photo grid */}
        {uploads.length > 0 && (
          <div className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-3">
            {uploads.map((item, idx) => (
              <BezelCard
                key={item.id}
                variant="dark"
                radius="xl"
                innerClassName="p-2.5"
              >
                <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-black ring-1 ring-ivory/[0.08]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.dataUrl}
                    alt={`Uploaded photo ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute top-2 left-2 rounded-full bg-darkroom/90 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-ivory ring-1 ring-ivory/[0.14]">
                    #{idx + 1}
                  </span>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                      aria-label={`Move photo ${idx + 1} left`}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-ivory/[0.08] text-ivory/80 ring-1 ring-ivory/[0.1] transition-[transform,background-color] duration-300 ease-spring hover:bg-ivory/[0.16] active:scale-[0.95] disabled:opacity-30"
                    >
                      <ArrowLeft size={14} weight="light" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === uploads.length - 1}
                      onClick={() => moveItem(idx, 1)}
                      aria-label={`Move photo ${idx + 1} right`}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-ivory/[0.08] text-ivory/80 ring-1 ring-ivory/[0.1] transition-[transform,background-color] duration-300 ease-spring hover:bg-ivory/[0.16] active:scale-[0.95] disabled:opacity-30"
                    >
                      <ArrowRight size={14} weight="light" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label={`Remove photo ${idx + 1}`}
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-coral/15 text-coral ring-1 ring-coral/25 transition-[transform,background-color,color] duration-300 ease-spring hover:bg-coral hover:text-ivory active:scale-[0.95]"
                  >
                    <Trash size={14} weight="light" />
                  </button>
                </div>
              </BezelCard>
            ))}

            {uploads.length < 6 && (
              <BezelCard variant="dark" radius="xl" innerClassName="p-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-full min-h-[156px] w-full flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-ivory/[0.16] bg-ivory/[0.02] text-xs font-medium text-ivory/65 transition-[border-color,color,background-color] duration-300 ease-spring hover:border-brass/55 hover:bg-ivory/[0.05] hover:text-ivory"
                >
                  <Images size={22} weight="light" className="text-brass" />
                  <span>Add photo ({6 - uploads.length} left)</span>
                </button>
              </BezelCard>
            )}
          </div>
        )}

        {/* Double-Bezel Footer CTA */}
        <BezelCard
          variant="dark"
          radius="xl"
          className="mt-8"
          innerClassName="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
        >
          <p className="font-mono text-xs tracking-[0.06em] text-ivory/65">
            {uploads.length === 0
              ? 'Add at least 1 photo to continue'
              : `${uploads.length} photo${uploads.length === 1 ? '' : 's'} ready for the darkroom`}
          </p>

          <IslandButton
            variant="coral"
            size="lg"
            disabled={uploads.length === 0 || processing}
            onClick={handleContinue}
            leadingIcon={<Check size={17} weight="light" />}
            icon={<ArrowUpRight size={17} weight="light" />}
          >
            Continue to Strip Editor
          </IslandButton>
        </BezelCard>
      </div>
    </div>
  );
}

// ─── CAMERA CAPTURE STAGE (ESPRESSO DARKROOM) ─────────────────────────────────

function CameraCaptureStage({
  mode,
  settings,
  filterId,
  localStream,
  remoteStream,
  mirror = true,
  segmenter,
  faceProp = 'none',
  faceLandmarker = null,
  me,
  partner,
  clockOffsetMs = 0,
  countdownPlan,
  duoShots = [],
  micEnabled = false,
  onToggleMic,
  reactions = [],
  messages = [],
  onSendReaction,
  onSendChat,
  onDuoSubmitFrame,
  onSoloComplete,
  onCancel,
}: CaptureStageProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const preBufferRef = useRef<PreShutterBuffer | null>(null);
  const clockOffsetRef = useRef(clockOffsetMs);
  clockOffsetRef.current = clockOffsetMs;

  const [curtainVisible, setCurtainVisible] = useState(true);
  const [countdownDigit, setCountdownDigit] = useState<number | null>(null);
  const [countdownKey, setCountdownKey] = useState(0);
  const [flashKey, setFlashKey] = useState(0);
  const [flashing, setFlashing] = useState(false);
  const [activeShotIndex, setActiveShotIndex] = useState(0);
  const [capturedThumbs, setCapturedThumbs] = useState<Record<number, string>>(
    {}
  );
  const [developing, setDeveloping] = useState(false);

  // Duo chat drawer state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [seenMsgCount, setSeenMsgCount] = useState(messages.length);

  // Track played reaction chimes
  const seenReactionsRef = useRef<Set<string>>(new Set());

  const styleDef = useMemo(
    () => getBoothStyleById(settings.style),
    [settings.style]
  );
  const activeFilter = useMemo(
    () => getFilterById(filterId ?? styleDef.filter),
    [filterId, styleDef.filter]
  );
  const sceneDef = useMemo(
    () => getSplitSceneById(settings.splitScene),
    [settings.splitScene]
  );
  const poseGuideDef = useMemo(
    () => getPoseGuideById(settings.poseGuide),
    [settings.poseGuide]
  );
  const poseGuideMarkup = useMemo(
    () => getPoseGuideMarkup(settings.poseGuide),
    [settings.poseGuide]
  );

  const mySeat: 0 | 1 = mode === 'duo' ? (me?.seat ?? 0) : 0;
  const useSegmentedCanvas =
    Boolean(localStream) &&
    settings.useAiBg &&
    settings.splitScene !== 'none' &&
    Boolean(segmenter);

  const useFacePropCanvas =
    Boolean(localStream) && faceProp !== 'none' && Boolean(faceLandmarker);

  const useLiveCanvas = useSegmentedCanvas || useFacePropCanvas;

  // Unmount velvet curtain after opening animation completes
  useEffect(() => {
    const timer = window.setTimeout(() => setCurtainVisible(false), 980);
    return () => window.clearTimeout(timer);
  }, []);

  // Attach local camera stream
  useEffect(() => {
    const video = localVideoRef.current;
    if (!video) return;
    if (video.srcObject !== (localStream ?? null)) {
      video.srcObject = localStream ?? null;
    }
    if (localStream) {
      video.play().catch(() => {});
    }
  }, [localStream, useLiveCanvas, mySeat]);

  // Attach remote camera stream in Duo mode
  useEffect(() => {
    const video = remoteVideoRef.current;
    if (!video) return;
    if (video.srcObject !== (remoteStream ?? null)) {
      video.srcObject = remoteStream ?? null;
    }
    if (remoteStream) {
      video.play().catch(() => {});
    }
  }, [remoteStream, mySeat]);

  // Unified live canvas composition for AI virtual scene and/or AR face props
  useEffect(() => {
    if (!useLiveCanvas) return;
    let rafId = 0;
    const render = () => {
      const video = localVideoRef.current;
      const canvas = liveCanvasRef.current;
      if (video && canvas && video.readyState >= 2) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const targetW = mode === 'duo' ? 600 : 960;
          const targetH = mode === 'duo' ? 800 : 720;
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          const ts = performance.now();
          if (useSegmentedCanvas && segmenter) {
            renderSegmentedScene(ctx, video, segmenter, {
              width: targetW,
              height: targetH,
              mirror,
              sceneId: settings.splitScene,
              side: mode === 'solo' ? 'full' : mySeat === 0 ? 'left' : 'right',
              timestampMs: ts,
            });
          } else {
            drawSourceCover(ctx, video, targetW, targetH, mirror);
          }

          if (useFacePropCanvas && faceLandmarker) {
            const faces = faceLandmarker.detectForVideo(video, ts);
            if (faces && faces.length > 0) {
              drawFaceProp(ctx, faceProp, faces, {
                width: targetW,
                height: targetH,
                srcWidth: video.videoWidth,
                srcHeight: video.videoHeight,
                mirror,
              });
            }
          }
        }
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [
    useLiveCanvas,
    useSegmentedCanvas,
    useFacePropCanvas,
    segmenter,
    faceLandmarker,
    faceProp,
    mirror,
    settings.splitScene,
    mode,
    mySeat,
  ]);

  // Play gentle reaction chime when new reactions arrive in Duo mode
  useEffect(() => {
    let added = false;
    for (const r of reactions) {
      if (!seenReactionsRef.current.has(r.id)) {
        seenReactionsRef.current.add(r.id);
        added = true;
      }
    }
    if (added && mode === 'duo') {
      playReactionChime();
    }
  }, [reactions, mode]);

  // Mark chat messages read when drawer is open
  useEffect(() => {
    if (chatOpen) {
      setSeenMsgCount(messages.length);
    }
  }, [chatOpen, messages.length]);

  // Helper: capture current frame from active source (live canvas or raw video)
  const captureCurrentSource = useCallback((): {
    dataUrl: string;
    liveFrames: string[];
  } | null => {
    const source: HTMLCanvasElement | HTMLVideoElement | null =
      useLiveCanvas && liveCanvasRef.current
        ? liveCanvasRef.current
        : localVideoRef.current;
    if (!source) return null;

    // Live canvas already applied mirror during renderSegmentedScene / drawSourceCover
    const shouldMirror = useLiveCanvas ? false : mirror;
    const width = mode === 'duo' ? 720 : 1200;
    const height = mode === 'duo' ? 960 : 900;

    const dataUrl = captureFrameDataUrl(source, {
      width,
      height,
      mirror: shouldMirror,
      quality: 0.9,
    });
    const liveFrames = preBufferRef.current?.snapshot() ?? [];
    preBufferRef.current?.clear();
    return { dataUrl, liveFrames };
  }, [useLiveCanvas, mirror, mode]);

  const pushPreShutterFrame = useCallback(() => {
    const source: HTMLCanvasElement | HTMLVideoElement | null =
      useLiveCanvas && liveCanvasRef.current
        ? liveCanvasRef.current
        : localVideoRef.current;
    if (!source) return;
    if (!preBufferRef.current) {
      preBufferRef.current = new PreShutterBuffer(8);
    }
    const shouldMirror = useLiveCanvas ? false : mirror;
    preBufferRef.current.push(source, shouldMirror);
  }, [useLiveCanvas, mirror]);

  const triggerShutterFlash = useCallback(() => {
    playShutter();
    setFlashing(true);
    setFlashKey((k) => k + 1);
    window.setTimeout(() => setFlashing(false), 430);
  }, []);

  // Build deterministic plan: Duo uses server countdownPlan; Solo builds local plan once
  const soloPlan = useMemo<CountdownPlan | null>(() => {
    if (mode !== 'solo') return null;
    const totalShots =
      settings.captureMode === '6-pick-4'
        ? 6
        : getRequiredShotCount(settings.layout);
    const now = Date.now();
    const firstShot = now + 1150 + settings.countdownSec * 1000;
    const interval = settings.countdownSec * 1000 + 1500;
    const shotTimestamps = Array.from(
      { length: totalShots },
      (_, idx) => firstShot + idx * interval
    );
    const prompts = settings.posePrompts
      ? pickPosePrompts(totalShots, 'solo')
      : [];
    return {
      totalShots,
      countdownSec: settings.countdownSec,
      shotTimestamps,
      prompts,
      startedAt: now,
    };
  }, [
    mode,
    settings.captureMode,
    settings.layout,
    settings.countdownSec,
    settings.posePrompts,
  ]);

  const activePlan = mode === 'duo' ? countdownPlan ?? null : soloPlan;

  // Keep latest callbacks in refs so RAF loop never restarts mid-shoot
  const onDuoSubmitRef = useRef(onDuoSubmitFrame);
  onDuoSubmitRef.current = onDuoSubmitFrame;
  const onSoloCompleteRef = useRef(onSoloComplete);
  onSoloCompleteRef.current = onSoloComplete;
  const captureRef = useRef(captureCurrentSource);
  captureRef.current = captureCurrentSource;
  const pushBufferRef = useRef(pushPreShutterFrame);
  pushBufferRef.current = pushPreShutterFrame;
  const duoShotsRef = useRef(duoShots);
  duoShotsRef.current = duoShots;

  // Main synchronized requestAnimationFrame capture scheduler
  useEffect(() => {
    if (!activePlan || activePlan.shotTimestamps.length === 0) return;

    preBufferRef.current = new PreShutterBuffer(8);
    let cancelled = false;
    let rafId = 0;
    const startNow =
      mode === 'duo' ? Date.now() + clockOffsetRef.current : Date.now();
    const pairedIndices = new Set(duoShotsRef.current.map((s) => s.index));
    let currentIdx = 0;
    while (
      currentIdx < activePlan.shotTimestamps.length &&
      (pairedIndices.has(currentIdx) ||
        activePlan.shotTimestamps[currentIdx] < startNow - 1500)
    ) {
      currentIdx += 1;
    }
    let lastTickKey = '';
    let lastBufferPushMs = 0;
    const capturedIndices = new Set<number>();
    const soloCaptured: CapturedShot[] = [];
    let finishTimer: number | null = null;

    setActiveShotIndex(
      Math.min(currentIdx, activePlan.shotTimestamps.length - 1)
    );
    setDeveloping(false);

    const step = () => {
      if (cancelled) return;

      if (currentIdx >= activePlan.shotTimestamps.length) {
        setCountdownDigit(null);
        setDeveloping(true);
        if (mode === 'solo' && finishTimer === null) {
          finishTimer = window.setTimeout(() => {
            if (!cancelled) {
              playPhotoDrop();
              onSoloCompleteRef.current?.(soloCaptured);
            }
          }, 680);
        }
        return;
      }

      const now =
        mode === 'duo' ? Date.now() + clockOffsetRef.current : Date.now();
      const targetTs = activePlan.shotTimestamps[currentIdx];
      const remMs = targetTs - now;

      // Capture pre-shutter burst frames in the ~1.7s leading up to the shutter
      if (remMs <= 1750 && remMs > 70 && now - lastBufferPushMs >= 200) {
        lastBufferPushMs = now;
        pushBufferRef.current();
      }

      if (remMs > 0) {
        const sec = Math.ceil(remMs / 1000);
        if (sec <= activePlan.countdownSec && sec >= 1) {
          const tickKey = `${currentIdx}-${sec}`;
          if (tickKey !== lastTickKey) {
            lastTickKey = tickKey;
            setCountdownDigit(sec);
            setCountdownKey((k) => k + 1);
            playCountdownTick(sec === 1);
          }
        } else {
          setCountdownDigit(null);
        }
      } else if (!capturedIndices.has(currentIdx)) {
        capturedIndices.add(currentIdx);
        setCountdownDigit(null);
        triggerShutterFlash();

        const captured = captureRef.current();
        const prompt = activePlan.prompts[currentIdx];
        const shotIdx = currentIdx;

        if (captured) {
          setCapturedThumbs((prev) => ({
            ...prev,
            [shotIdx]: captured.dataUrl,
          }));

          if (mode === 'duo') {
            onDuoSubmitRef.current?.(
              shotIdx,
              captured.dataUrl,
              captured.liveFrames
            );
          } else {
            soloCaptured.push({
              id: `solo-${shotIdx}-${Date.now()}`,
              index: shotIdx,
              dataUrl: captured.dataUrl,
              ...(captured.liveFrames.length > 0
                ? { liveFrames: captured.liveFrames }
                : {}),
              ...(prompt ? { prompt } : {}),
              createdAt: Date.now(),
            });
          }
        }

        currentIdx += 1;
        setActiveShotIndex(
          Math.min(currentIdx, activePlan.shotTimestamps.length - 1)
        );
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (finishTimer !== null) {
        window.clearTimeout(finishTimer);
      }
      preBufferRef.current?.clear();
    };
  }, [activePlan, mode, triggerShutterFlash]);

  const totalShots =
    activePlan?.totalShots ??
    (settings.captureMode === '6-pick-4'
      ? 6
      : getRequiredShotCount(settings.layout));
  const currentPrompt =
    settings.posePrompts && activePlan?.prompts?.[activeShotIndex]
      ? activePlan.prompts[activeShotIndex]
      : null;

  const unreadChat = chatOpen ? 0 : Math.max(0, messages.length - seenMsgCount);

  const handleChatSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    onSendChat?.(trimmed);
    setChatInput('');
  };

  const renderLocalCamera = () => (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <video
        ref={localVideoRef}
        autoPlay
        playsInline
        muted
        className={`h-full w-full object-cover ${
          useLiveCanvas
            ? 'pointer-events-none absolute inset-0 opacity-0'
            : 'opacity-100'
        }`}
        style={{
          transform: mirror ? 'scaleX(-1)' : undefined,
          filter: activeFilter.cssFilter,
        }}
      />

      {useLiveCanvas && (
        <canvas
          ref={liveCanvasRef}
          className="h-full w-full object-cover"
          style={{ filter: activeFilter.cssFilter }}
        />
      )}

      {!useSegmentedCanvas && settings.splitScene !== 'none' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20 mix-blend-soft-light"
          style={{
            background: `linear-gradient(135deg, ${sceneDef.previewColors[0]}, ${sceneDef.previewColors[1]})`,
          }}
        />
      )}
    </div>
  );

  const renderRemoteCamera = () => (
    <div className="relative h-full w-full overflow-hidden bg-[#181411]">
      {remoteStream ? (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className="h-full w-full object-cover"
          style={{ filter: activeFilter.cssFilter }}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center font-mono text-xs text-ivory/55">
          {partner?.name ?? 'Partner'} camera stream
        </div>
      )}
    </div>
  );

  return (
    <div className="relative flex min-h-[100dvh] flex-col justify-between overflow-hidden bg-darkroom pt-24 pb-10 text-ivory">
      {/* ── VELVET CURTAIN REVEAL ───────────────────────────────────────────── */}
      {curtainVisible && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 flex overflow-hidden"
        >
          <div
            className="animate-curtain-left h-full w-1/2 border-r-2 border-brass/70"
            style={{
              background:
                'repeating-linear-gradient(90deg, #3B1117 0px, #591823 28px, #2A0A0F 56px)',
            }}
          />
          <div
            className="animate-curtain-right h-full w-1/2 border-l-2 border-brass/70"
            style={{
              background:
                'repeating-linear-gradient(90deg, #2A0A0F 0px, #591823 28px, #3B1117 56px)',
            }}
          />
        </div>
      )}

      {/* ── SHUTTER FLASH OVERLAY ───────────────────────────────────────────── */}
      {flashing && (
        <div
          key={flashKey}
          aria-hidden="true"
          className="animate-shutter-flash pointer-events-none fixed inset-0 z-40 bg-[#FFFDF8]"
        />
      )}

      {/* ── TOP HUD (NO INLINE BACKDROP-BLUR) ───────────────────────────────── */}
      <div className="relative z-20 mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#161310] px-3.5 py-1.5 font-mono text-xs font-medium tracking-[0.14em] text-ivory ring-1 ring-ivory/[0.12]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-coral" />
            <span>
              SHOT{' '}
              {String(Math.min(activeShotIndex + 1, totalShots)).padStart(
                2,
                '0'
              )}{' '}
              / {String(totalShots).padStart(2, '0')}
            </span>
          </div>

          <span className="hidden rounded-full bg-ivory/[0.06] px-3 py-1.5 font-mono text-[10px] tracking-[0.2em] text-ivory/65 uppercase ring-1 ring-ivory/[0.09] sm:inline-block">
            {activeFilter.name}
          </span>
        </div>

        {/* Pose Prompt Banner */}
        {currentPrompt && !developing && (
          <div className="order-3 flex w-full items-center justify-center gap-2 rounded-full bg-[#1D1711] px-4 py-2 text-center ring-1 ring-brass/45 sm:order-2 sm:w-auto">
            <Sparkle size={16} weight="light" className="shrink-0 text-brass" />
            <span className="font-display text-sm font-medium text-ivory sm:text-base">
              {currentPrompt}
            </span>
          </div>
        )}

        {/* Controls: Mic (Duo) + Exit */}
        <div className="order-2 flex items-center gap-2 sm:order-3">
          {mode === 'duo' && onToggleMic && (
            <button
              type="button"
              onClick={onToggleMic}
              aria-pressed={micEnabled}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium ring-1 transition-[transform,background-color,color] duration-300 ease-spring active:scale-[0.98] ${
                micEnabled
                  ? 'bg-coral text-ivory ring-coral'
                  : 'bg-[#161310] text-ivory/80 ring-ivory/[0.14] hover:bg-ivory/[0.12]'
              }`}
            >
              {micEnabled ? (
                <Microphone size={15} weight="light" />
              ) : (
                <MicrophoneSlash size={15} weight="light" />
              )}
              <span className="hidden sm:inline">
                {micEnabled ? 'Mic On' : 'Muted'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#161310] px-3.5 py-1.5 text-xs font-medium text-ivory/85 ring-1 ring-ivory/[0.14] transition-[transform,background-color,color] duration-300 ease-spring hover:bg-ivory/[0.14] hover:text-ivory active:scale-[0.98]"
          >
            <X size={14} weight="light" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* ── MAIN DOUBLE-BEZEL VIEWFINDER STAGE ──────────────────────────────── */}
      <div className="relative mx-auto my-5 flex w-full max-w-5xl flex-1 items-center justify-center px-4 sm:px-6">
        <BezelCard
          variant="dark"
          radius="2xl"
          className="w-full"
          innerClassName="p-2 sm:p-2.5"
        >
          <div className="relative aspect-[4/3] max-h-[60dvh] w-full overflow-hidden rounded-[1.25rem] bg-black ring-1 ring-ivory/[0.08]">
            {mode === 'duo' ? (
              <div className="grid h-full w-full grid-cols-2">
                {mySeat === 0 ? (
                  <>
                    {renderLocalCamera()}
                    {renderRemoteCamera()}
                  </>
                ) : (
                  <>
                    {renderRemoteCamera()}
                    {renderLocalCamera()}
                  </>
                )}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-ivory/25"
                />
              </div>
            ) : (
              renderLocalCamera()
            )}

            {/* Non-Captured Champagne-Brass SVG Pose Guide Overlay */}
            {poseGuideMarkup && !developing && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
              >
                <svg
                  viewBox={poseGuideMarkup.viewBox}
                  preserveAspectRatio="xMidYMid meet"
                  className="h-full w-full"
                >
                  {poseGuideMarkup.paths.map((p, idx) => (
                    <path
                      key={idx}
                      d={p.d}
                      fill="none"
                      stroke="rgba(198, 155, 82, 0.72)"
                      strokeWidth={p.strokeWidth ?? 1.2}
                      strokeOpacity={p.opacity ?? 0.85}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray={p.dashed ? '3 2.2' : undefined}
                    />
                  ))}
                  {poseGuideMarkup.circles.map((c, idx) => (
                    <circle
                      key={idx}
                      cx={c.cx}
                      cy={c.cy}
                      r={c.r}
                      fill={c.filled ? 'rgba(198, 155, 82, 0.72)' : 'none'}
                      stroke={c.filled ? 'none' : 'rgba(198, 155, 82, 0.72)'}
                      strokeWidth={1.1}
                      strokeDasharray={c.dashed ? '2.5 2' : undefined}
                      opacity={c.opacity ?? 0.85}
                    />
                  ))}
                </svg>

                <div className="absolute top-4 right-4 max-w-[48%] truncate rounded-full bg-darkroom/85 px-3 py-1 font-mono text-[10px] tracking-[0.12em] text-brass uppercase ring-1 ring-brass/35">
                  {poseGuideDef.name}
                </div>
              </div>
            )}

            {/* Fine champagne-brass viewfinder corner reticles */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-4 sm:inset-5"
            >
              <span className="absolute top-0 left-0 h-5 w-5 border-t border-l border-brass/65" />
              <span className="absolute top-0 right-0 h-5 w-5 border-t border-r border-brass/65" />
              <span className="absolute bottom-0 left-0 h-5 w-5 border-b border-l border-brass/65" />
              <span className="absolute right-0 bottom-0 h-5 w-5 border-r border-b border-brass/65" />
            </div>

            {/* Big Tactile Countdown Overlay */}
            {countdownDigit !== null && !developing && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  key={countdownKey}
                  className="animate-countdown-pop flex h-32 w-32 items-center justify-center rounded-full bg-darkroom/75 font-display text-7xl font-semibold text-ivory ring-1 ring-brass/55 sm:h-40 sm:w-40 sm:text-8xl"
                >
                  {countdownDigit}
                </div>
              </div>
            )}

            {/* Waiting for Duo plan / Developing overlay */}
            {(developing || (mode === 'duo' && !activePlan)) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 bg-darkroom/85 text-center">
                <CircleNotch
                  size={34}
                  weight="light"
                  className="animate-spin text-brass"
                />
                <p className="font-display text-lg font-medium text-ivory">
                  {developing
                    ? mode === 'duo'
                      ? 'Developing film & pairing with partner…'
                      : 'Developing your film strip…'
                    : 'Syncing shutters with partner…'}
                </p>
              </div>
            )}

            {/* Floating Duo Emoji Reactions */}
            {mode === 'duo' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden"
              >
                {reactions.slice(-14).map((r) => (
                  <span
                    key={r.id}
                    className="animate-reaction-float absolute bottom-8 text-3xl sm:text-4xl"
                    style={{
                      left: `${Math.max(10, Math.min(90, r.x * 100))}%`,
                    }}
                  >
                    {r.emoji}
                  </span>
                ))}
              </div>
            )}
          </div>
        </BezelCard>
      </div>

      {/* ── BOTTOM RAIL: FILM THUMBNAILS + DUO REACTIONS & CHAT ─────────────── */}
      <div className="relative z-20 mx-auto w-full max-w-5xl px-4 sm:px-6">
        <BezelCard
          variant="dark"
          radius="xl"
          innerClassName="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
        >
          {/* Live film-strip thumbnail rail */}
          <div className="flex flex-1 items-center gap-2 overflow-x-auto py-0.5">
            {Array.from({ length: totalShots }).map((_, idx) => {
              const pairedShot = duoShots.find((s) => s.index === idx);
              const thumbUrl = capturedThumbs[idx];
              const isCurrent = idx === activeShotIndex && !developing;

              return (
                <div
                  key={idx}
                  className={`relative h-12 w-16 shrink-0 overflow-hidden rounded-xl transition-[transform,box-shadow,border-color] duration-300 ease-spring sm:h-14 sm:w-20 ${
                    isCurrent
                      ? 'ring-2 ring-coral'
                      : pairedShot || thumbUrl
                        ? 'ring-1 ring-brass/65'
                        : 'bg-black/50 ring-1 ring-ivory/[0.12]'
                  }`}
                >
                  {pairedShot?.leftDataUrl && pairedShot?.rightDataUrl ? (
                    <div className="grid h-full w-full grid-cols-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={pairedShot.leftDataUrl}
                        alt={`Shot ${idx + 1} left`}
                        className="h-full w-full object-cover"
                      />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={pairedShot.rightDataUrl}
                        alt={`Shot ${idx + 1} right`}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : thumbUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumbUrl}
                      alt={`Captured shot ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-mono text-[10px] text-ivory/40">
                      {String(idx + 1).padStart(2, '0')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Duo Quick Reaction Dock + Collapsible Chat Toggle */}
          {mode === 'duo' && (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-full bg-darkroom/75 px-2 py-1 ring-1 ring-ivory/[0.1]">
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onSendReaction?.(emoji)}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-base transition-transform duration-300 ease-spring hover:scale-125 active:scale-95"
                    aria-label={`Send ${emoji} reaction`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setChatOpen((prev) => !prev)}
                className={`relative inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium ring-1 transition-[transform,background-color,color] duration-300 ease-spring active:scale-[0.98] ${
                  chatOpen
                    ? 'bg-brass text-darkroom ring-brass'
                    : 'bg-ivory/[0.08] text-ivory ring-ivory/[0.14] hover:bg-ivory/[0.15]'
                }`}
              >
                <ChatCircle size={15} weight="light" />
                <span className="hidden sm:inline">Chat</span>
                {unreadChat > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 font-mono text-[10px] text-ivory">
                    {unreadChat}
                  </span>
                )}
              </button>
            </div>
          )}
        </BezelCard>

        {/* Floating Duo Mini Chat Drawer Overlay (keeps backdrop-blur-2xl) */}
        {mode === 'duo' && chatOpen && (
          <div className="koma-shadow-ambient absolute right-4 bottom-24 z-30 w-72 rounded-[1.75rem] bg-darkroom/82 p-1.5 ring-1 ring-ivory/[0.14] backdrop-blur-2xl sm:right-6 sm:w-80">
            <div className="overflow-hidden rounded-[calc(1.75rem-0.375rem)] bg-[#161310]/88 ring-1 ring-ivory/[0.06]">
              <div className="flex items-center justify-between border-b border-ivory/[0.08] px-4 py-3">
                <span className="font-mono text-[10px] font-semibold tracking-[0.2em] text-brass uppercase">
                  Booth Chat
                </span>
                <button
                  type="button"
                  onClick={() => setChatOpen(false)}
                  aria-label="Close chat"
                  className="flex h-7 w-7 items-center justify-center rounded-full text-ivory/60 transition-colors duration-300 ease-spring hover:bg-ivory/10 hover:text-ivory"
                >
                  <X size={14} weight="light" />
                </button>
              </div>

              <div className="max-h-48 space-y-2.5 overflow-y-auto px-4 py-3 text-xs">
                {messages.length === 0 ? (
                  <p className="py-4 text-center text-ivory/45">
                    Send a quick note to your booth partner…
                  </p>
                ) : (
                  messages.slice(-30).map((msg) => {
                    const isMine = msg.senderId === me?.id;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isMine ? 'items-end' : 'items-start'
                        }`}
                      >
                        <span className="mb-0.5 font-mono text-[9px] text-ivory/45">
                          {isMine ? 'You' : msg.senderName}
                        </span>
                        <div
                          className={`max-w-[85%] rounded-2xl px-3 py-1.5 ${
                            isMine
                              ? 'bg-coral text-ivory'
                              : 'bg-ivory/[0.1] text-ivory'
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleChatSubmit}
                className="flex items-center gap-1.5 border-t border-ivory/[0.08] p-2.5"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value.slice(0, 280))}
                  placeholder="Say hi…"
                  className="min-w-0 flex-1 rounded-full bg-ivory/[0.08] px-3.5 py-2 text-xs text-ivory ring-1 ring-ivory/[0.1] placeholder:text-ivory/40 focus:ring-brass focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim()}
                  aria-label="Send message"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-coral text-ivory transition-[transform,background-color] duration-300 ease-spring hover:bg-coral-dark active:scale-[0.95] disabled:opacity-40"
                >
                  <PaperPlaneTilt size={14} weight="light" />
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
