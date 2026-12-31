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
  ArrowsClockwise,
  ChatCircle,
  Check,
  CircleNotch,
  Images,
  Microphone,
  MicrophoneSlash,
  PaperPlaneTilt,
  Sparkle,
  SpeakerHigh,
  Trash,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import { PoseGuideOverlay } from '@/components/booth/PoseGuideOverlay';
import {
  BezelCard,
  Eyebrow,
  IslandButton,
  Reveal,
} from '@/components/ui/StudioPrimitives';
import { useLiveCanvasPreview } from '@/hooks/useBoothVision';
import { useRemoteVideo } from '@/hooks/useRemoteVideo';
import { captureFrameDataUrl, PreShutterBuffer } from '@/lib/camera';
import type { FaceLandmarkerHandle } from '@/lib/faceProps';
import type { RemoteVideoStatus } from '@/lib/webrtc';
import {
  getBoothStyleById,
  getFilterById,
  getSplitSceneById,
  pickPosePrompts,
} from '@/lib/presets';
import type { SelfieSegmenterHandle } from '@/lib/segmentation';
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
  remoteVideoStatus?: RemoteVideoStatus;
  onRetryPartnerVideo?: () => void;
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
const MAX_UPLOAD_FILE_BYTES = 20 * 1024 * 1024;

async function fileToResizedJpegDataUrl(
  file: File,
  maxEdge = 1400
): Promise<string> {
  if (file.size > MAX_UPLOAD_FILE_BYTES) {
    throw new Error('Each photo must be 20 MB or smaller.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unsupported image format'));
      el.src = objectUrl;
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
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.9);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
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
  const uploadsCountRef = useRef(0);
  uploadsCountRef.current = uploads.length;
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const requiredCount = getRequiredShotCount(settings.layout);

  const ingestFiles = useCallback(async (fileList: FileList | File[]) => {
    const remaining = Math.max(0, 6 - uploadsCountRef.current);
    if (remaining === 0) {
      setUploadError('You already have 6 photos loaded. Remove one to add another.');
      return;
    }

    const files = Array.from(fileList).filter((f) =>
      f.type.startsWith('image/')
    );
    if (files.length === 0) {
      setUploadError('Please pick image files (JPG, PNG, or WebP).');
      return;
    }

    const selected = files.slice(0, remaining);
    const trimmedCount = files.length - selected.length;

    setUploadError(null);
    setProcessing(true);
    try {
      const converted: Array<{ id: string; dataUrl: string }> = [];
      let failedCount = 0;
      let firstFailure = '';

      for (const file of selected) {
        try {
          const dataUrl = await fileToResizedJpegDataUrl(file);
          converted.push({
            id: `upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            dataUrl,
          });
        } catch (err) {
          failedCount += 1;
          if (!firstFailure) {
            firstFailure =
              err instanceof Error ? err.message : 'Unsupported image format';
          }
        }
      }

      if (converted.length > 0) {
        setUploads((prev) => [...prev, ...converted].slice(0, 6));
      }

      if (failedCount > 0) {
        setUploadError(
          `Skipped ${failedCount} photo${failedCount === 1 ? '' : 's'} (${firstFailure}). Use JPG, PNG, or WebP under 20 MB.`
        );
      } else if (trimmedCount > 0) {
        setUploadError(
          `Loaded ${converted.length} photo${converted.length === 1 ? '' : 's'} (6-photo maximum reached).`
        );
      }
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
    <div className="min-h-[100dvh] bg-darkroom px-4 pt-[calc(5rem+env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] text-[#F5F5F7] sm:px-6 sm:pt-[calc(6rem+env(safe-area-inset-top))] sm:pb-16">
      <div className="mx-auto max-w-4xl">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <Eyebrow tone="dark">Upload &amp; Craft Studio</Eyebrow>
              <h1 className="mt-3 font-display text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">
                Drop 1-6 favorite photos
              </h1>
              <p className="mt-2 max-w-xl text-sm text-[#F5F5F7]/65">
                Reorder your frames below, then decorate with Life4Cuts borders,
                film filters, stickers, and ink.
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

        {/* Darkroom Dropzone */}
        <Reveal delayMs={60}>
          <BezelCard variant="dark" radius="2xl" className="mt-8" innerClassName="p-2">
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
              aria-label="Upload 1 to 6 photos from your device"
              aria-describedby="upload-dropzone-hint"
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`relative flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-11 text-center transition-[background-color,border-color] duration-500 ease-spring focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:outline-none ${
                dragging
                  ? 'border-accent bg-accent/12'
                  : 'border-white/15 bg-white/[0.02] hover:border-white/30 hover:bg-white/[0.04]'
              }`}
            >
              {/* Viewfinder corner reticles */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-4"
              >
                <span className="absolute top-0 left-0 h-3.5 w-3.5 border-t border-l border-white/40" />
                <span className="absolute top-0 right-0 h-3.5 w-3.5 border-t border-r border-white/40" />
                <span className="absolute bottom-0 left-0 h-3.5 w-3.5 border-b border-l border-white/40" />
                <span className="absolute right-0 bottom-0 h-3.5 w-3.5 border-r border-b border-white/40" />
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
              <span id="upload-dropzone-hint" className="sr-only">
                Press Enter or Space to choose up to 6 image files, or drag and drop images here.
              </span>
              <div className="flex h-13 w-13 items-center justify-center rounded-full border border-white/12 bg-white/[0.07] text-[#F25C4B]">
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
              <p className="mt-4 font-display text-lg font-medium text-[#F5F5F7]">
                {processing
                  ? 'Preparing crisp studio frames…'
                  : 'Click to browse or drag and drop photos here'}
              </p>
              <p className="mt-1.5 font-mono text-xs tracking-[0.08em] text-[#F5F5F7]/60">
                {uploads.length} / 6 loaded · Recommended: {requiredCount} for
                your selected layout
              </p>
            </div>
          </BezelCard>
        </Reveal>

        {uploadError && (
          <p className="mt-3 font-mono text-xs text-[#F25C4B]" role="alert">
            {uploadError}
          </p>
        )}

        {/* Uploaded photo grid */}
        {uploads.length > 0 && (
          <div className="mt-7 grid grid-cols-1 gap-4 min-[380px]:grid-cols-2 sm:grid-cols-3">
            {uploads.map((item, idx) => (
              <BezelCard
                key={item.id}
                variant="dark"
                radius="xl"
                innerClassName="p-2.5"
              >
                <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-white/10 bg-black">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.dataUrl}
                    alt={`Uploaded photo ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute top-2 left-2 rounded-full border border-white/15 bg-darkroom/90 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#F5F5F7]">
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
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-white/12 bg-white/[0.08] text-[#F5F5F7]/85 transition-[transform,background-color] duration-300 ease-spring hover:bg-white/[0.16] active:scale-[0.95] disabled:opacity-30"
                    >
                      <ArrowLeft size={14} weight="light" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === uploads.length - 1}
                      onClick={() => moveItem(idx, 1)}
                      aria-label={`Move photo ${idx + 1} right`}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-white/12 bg-white/[0.08] text-[#F5F5F7]/85 transition-[transform,background-color] duration-300 ease-spring hover:bg-white/[0.16] active:scale-[0.95] disabled:opacity-30"
                    >
                      <ArrowRight size={14} weight="light" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label={`Remove photo ${idx + 1}`}
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-accent/35 bg-accent/15 text-[#F25C4B] transition-[transform,background-color,color] duration-300 ease-spring hover:bg-accent hover:text-[#FAFAFA] active:scale-[0.95]"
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
                  className="flex h-full min-h-[156px] w-full flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-white/15 bg-white/[0.02] text-xs font-medium text-[#F5F5F7]/65 transition-[border-color,color,background-color] duration-300 ease-spring hover:border-white/30 hover:bg-white/[0.05] hover:text-[#F5F5F7]"
                >
                  <Images size={22} weight="light" className="text-[#F25C4B]" />
                  <span>Add photo ({6 - uploads.length} left)</span>
                </button>
              </BezelCard>
            )}
          </div>
        )}

        {/* Footer CTA */}
        <BezelCard
          variant="dark"
          radius="xl"
          className="mt-8"
          innerClassName="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
        >
          <p className="font-mono text-xs tracking-[0.06em] text-[#F5F5F7]/65">
            {uploads.length === 0
              ? 'Add at least 1 photo to continue'
              : `${uploads.length} photo${uploads.length === 1 ? '' : 's'} ready for the darkroom`}
          </p>

          <IslandButton
            variant="coral"
            size="lg"
            disabled={uploads.length === 0 || processing}
            onClick={handleContinue}
            className="w-full justify-between sm:w-auto sm:justify-center"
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
  remoteVideoStatus = 'idle',
  onRetryPartnerVideo,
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
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const preBufferRef = useRef<PreShutterBuffer | null>(null);
  const clockOffsetRef = useRef(clockOffsetMs);
  clockOffsetRef.current = clockOffsetMs;

  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && Boolean(window.matchMedia)
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : true
  );
  const [curtainVisible, setCurtainVisible] = useState<boolean>(() =>
    typeof window !== 'undefined' && Boolean(window.matchMedia)
      ? !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const [countdownDigit, setCountdownDigit] = useState<number | null>(null);
  const [countdownKey, setCountdownKey] = useState(0);
  const [flashKey, setFlashKey] = useState(0);
  const [flashing, setFlashing] = useState(false);
  const [activeShotIndex, setActiveShotIndex] = useState(0);
  const [capturedThumbs, setCapturedThumbs] = useState<Record<number, string>>(
    {}
  );
  const [developing, setDeveloping] = useState(false);

  // Detect prefers-reduced-motion to disable strobe flash & curtain motion
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setReducedMotion(mq.matches);
      if (mq.matches) setCurtainVisible(false);
    };
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  // Duo chat drawer state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [seenMsgCount, setSeenMsgCount] = useState(messages.length);
  const chatTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!chatOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setChatOpen(false);
        chatTriggerRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [chatOpen]);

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

  // Attach remote camera stream in Duo mode with autoplay fallback
  const {
    videoRef: remoteVideoRef,
    hasVideo: hasRemoteVideo,
    audioBlocked: remoteAudioBlocked,
    unmuteAudio: unmuteRemoteAudio,
  } = useRemoteVideo(remoteStream, mySeat);

  // Unified live canvas composition for AI virtual scene and/or AR face props
  useLiveCanvasPreview({
    enabled: useLiveCanvas,
    videoRef: localVideoRef,
    canvasRef: liveCanvasRef,
    targetWidth: mode === 'duo' ? 600 : 960,
    targetHeight: mode === 'duo' ? 800 : 720,
    mirror,
    showSegmented: useSegmentedCanvas,
    segmenter: segmenter ?? null,
    splitScene: settings.splitScene,
    side: mode === 'solo' ? 'full' : mySeat === 0 ? 'left' : 'right',
    showFaceProp: useFacePropCanvas,
    faceLandmarker,
    faceProp,
  });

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

  const renderRemoteCamera = () => {
    const isVideoFailed =
      Boolean(partner?.connected) &&
      !hasRemoteVideo &&
      remoteVideoStatus === 'failed';

    return (
      <div className="relative h-full w-full overflow-hidden bg-[#141417]">
        {remoteStream && (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className={
              hasRemoteVideo
                ? 'h-full w-full object-cover'
                : 'pointer-events-none absolute inset-0 h-full w-full object-cover opacity-0'
            }
            style={{
              transform: partner?.mirrored === false ? undefined : 'scaleX(-1)',
              filter: activeFilter.cssFilter,
            }}
          />
        )}

        {!hasRemoteVideo && (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 p-4 text-center font-mono text-xs text-[#F5F5F7]/65">
            <span>
              {isVideoFailed
                ? 'Direct video blocked by network'
                : `${partner?.name ?? 'Partner'} connecting video…`}
            </span>
            {isVideoFailed && onRetryPartnerVideo && (
              <button
                type="button"
                onClick={onRetryPartnerVideo}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 font-sans text-xs font-medium text-[#F5F5F7] transition-colors duration-200 hover:bg-white/20"
              >
                <ArrowsClockwise size={13} weight="light" />
                <span>Retry Video</span>
              </button>
            )}
          </div>
        )}

        {Boolean(remoteStream) && remoteAudioBlocked && (
          <button
            type="button"
            onClick={unmuteRemoteAudio}
            className="absolute right-2.5 bottom-2.5 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-darkroom/90 px-3 py-1.5 font-mono text-[10px] font-medium tracking-[0.06em] text-[#F5F5F7] transition-colors duration-200 hover:bg-darkroom sm:right-3 sm:bottom-3"
          >
            <SpeakerHigh size={13} weight="light" className="text-[#F25C4B]" />
            <span>Tap for audio</span>
          </button>
        )}
      </div>
    );
  };

  const latestIncomingMsg = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].senderId !== me?.id) return messages[i];
    }
    return null;
  }, [messages, me?.id]);

  const assertiveAnnouncement = developing
    ? 'Developing your film strip.'
    : flashing
      ? `Captured shot ${Math.min(activeShotIndex + 1, totalShots)} of ${totalShots}.`
      : countdownDigit !== null
        ? `${countdownDigit}`
        : '';

  return (
    <div className="relative flex min-h-[100dvh] flex-col justify-between overflow-hidden bg-darkroom pt-[calc(5rem+env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#F5F5F7] sm:pt-[calc(6rem+env(safe-area-inset-top))] sm:pb-10">
      {/* Screen-reader live regions for countdown, shutter, pose prompts & Duo chat */}
      <div className="sr-only" role="status" aria-live="assertive" aria-atomic="true">
        {assertiveAnnouncement}
      </div>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {currentPrompt && !developing ? `Pose prompt: ${currentPrompt}` : ''}
      </div>
      {mode === 'duo' && (
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {latestIncomingMsg
            ? `Message from ${latestIncomingMsg.senderName}: ${latestIncomingMsg.text}`
            : ''}
        </div>
      )}

      {/* VELVET CURTAIN REVEAL (skipped when prefers-reduced-motion is active) */}
      {curtainVisible && !reducedMotion && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 flex overflow-hidden"
        >
          <div
            className="animate-curtain-left h-full w-1/2 border-r border-white/25"
            style={{
              background:
                'repeating-linear-gradient(90deg, #3B1117 0px, #591823 28px, #2A0A0F 56px)',
            }}
          />
          <div
            className="animate-curtain-right h-full w-1/2 border-l border-white/25"
            style={{
              background:
                'repeating-linear-gradient(90deg, #2A0A0F 0px, #591823 28px, #3B1117 56px)',
            }}
          />
        </div>
      )}

      {/* SHUTTER FEEDBACK: full flash normally, non-strobing indicator for reduced motion */}
      {flashing &&
        (reducedMotion ? (
          <div
            key={flashKey}
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-40 border-4 border-accent"
          />
        ) : (
          <div
            key={flashKey}
            aria-hidden="true"
            className="animate-shutter-flash pointer-events-none fixed inset-0 z-40 bg-[#FFFDF8]"
          />
        ))}

      {/* TOP HUD */}
      <div className="relative z-20 mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-[#161619] px-3.5 py-1.5 font-mono text-xs font-medium tracking-[0.14em] text-[#F5F5F7]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
            <span>
              SHOT{' '}
              {String(Math.min(activeShotIndex + 1, totalShots)).padStart(
                2,
                '0'
              )}{' '}
              / {String(totalShots).padStart(2, '0')}
            </span>
          </div>

          <span className="hidden rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 font-mono text-[10px] tracking-[0.2em] text-[#F5F5F7]/70 uppercase sm:inline-block">
            {activeFilter.name}
          </span>
        </div>

        {/* Pose Prompt Banner */}
        {currentPrompt && !developing && (
          <div className="order-3 flex w-full items-center justify-center gap-2 rounded-full border border-[#F25C4B]/45 bg-[#161619] px-4 py-2 text-center sm:order-2 sm:w-auto">
            <Sparkle
              size={16}
              weight="light"
              className="shrink-0 text-[#F25C4B]"
            />
            <span className="font-display text-sm font-medium text-[#F5F5F7] sm:text-base">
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
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-[transform,background-color,color] duration-300 ease-spring active:scale-[0.98] ${
                micEnabled
                  ? 'border-accent bg-accent text-[#FAFAFA]'
                  : 'border-white/15 bg-[#161619] text-[#F5F5F7]/85 hover:bg-white/[0.12]'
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
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#161619] px-3.5 py-1.5 text-xs font-medium whitespace-nowrap text-[#F5F5F7]/85 transition-[transform,background-color,color] duration-300 ease-spring hover:bg-white/[0.14] hover:text-[#F5F5F7] active:scale-[0.98]"
          >
            <X size={14} weight="light" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* MAIN VIEWFINDER STAGE */}
      <div className="relative mx-auto my-5 flex w-full max-w-5xl flex-1 items-center justify-center px-4 sm:px-6">
        <BezelCard
          variant="dark"
          radius="2xl"
          className="w-full"
          innerClassName="p-2 sm:p-2.5"
        >
          <div className="relative aspect-[4/3] max-h-[52dvh] w-full overflow-hidden rounded-xl border border-white/10 bg-black sm:max-h-[60dvh]">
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
                  className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/25"
                />
              </div>
            ) : (
              renderLocalCamera()
            )}

            {/* Non-Captured SVG Pose Guide Overlay */}
            {!developing && (
              <PoseGuideOverlay
                guideId={settings.poseGuide}
                badgeClassName="top-4 right-4 max-w-[48%]"
              />
            )}

            {/* Viewfinder corner reticles */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-4 sm:inset-5"
            >
              <span className="absolute top-0 left-0 h-5 w-5 border-t border-l border-white/50" />
              <span className="absolute top-0 right-0 h-5 w-5 border-t border-r border-white/50" />
              <span className="absolute bottom-0 left-0 h-5 w-5 border-b border-l border-white/50" />
              <span className="absolute right-0 bottom-0 h-5 w-5 border-r border-b border-white/50" />
            </div>

            {/* Big Tactile Countdown Overlay */}
            {countdownDigit !== null && !developing && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  key={countdownKey}
                  className="animate-countdown-pop flex h-32 w-32 items-center justify-center rounded-full border border-[#F25C4B]/60 bg-darkroom/80 font-display text-7xl font-semibold text-[#F5F5F7] sm:h-40 sm:w-40 sm:text-8xl"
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
                  className="animate-spin text-[#F25C4B]"
                />
                <p className="font-display text-lg font-medium text-[#F5F5F7]">
                  {developing
                    ? mode === 'duo'
                      ? 'Developing film and pairing with partner…'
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

      {/* BOTTOM RAIL: FILM THUMBNAILS + DUO REACTIONS & CHAT */}
      <div className="relative z-20 mx-auto w-full max-w-5xl px-4 sm:px-6">
        <BezelCard
          variant="dark"
          radius="xl"
          innerClassName="flex flex-col gap-3 px-3 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-3.5"
        >
          {/* Live film-strip thumbnail rail */}
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-0.5">
            {Array.from({ length: totalShots }).map((_, idx) => {
              const pairedShot = duoShots.find((s) => s.index === idx);
              const thumbUrl = capturedThumbs[idx];
              const isCurrent = idx === activeShotIndex && !developing;

              return (
                <div
                  key={idx}
                  className={`relative h-12 w-16 shrink-0 overflow-hidden rounded-xl transition-[transform,box-shadow,border-color] duration-300 ease-spring sm:h-14 sm:w-20 ${
                    isCurrent
                      ? 'ring-2 ring-accent'
                      : pairedShot || thumbUrl
                        ? 'border border-white/30'
                        : 'border border-white/12 bg-black/50'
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
                    <div className="flex h-full w-full items-center justify-center font-mono text-[10px] text-[#F5F5F7]/45">
                      {String(idx + 1).padStart(2, '0')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Duo Quick Reaction Dock + Collapsible Chat Toggle */}
          {mode === 'duo' && (
            <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
              <div className="flex items-center gap-0.5 rounded-full border border-white/10 bg-darkroom/80 px-1.5 py-1 sm:gap-1 sm:px-2">
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onSendReaction?.(emoji)}
                    className="relative flex h-9 w-9 items-center justify-center rounded-full text-base transition-transform duration-300 ease-spring hover:scale-125 active:scale-95 after:absolute after:-inset-1 sm:h-8 sm:w-8 sm:after:inset-0"
                    aria-label={`Send ${emoji} reaction`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              <button
                ref={chatTriggerRef}
                type="button"
                onClick={() => setChatOpen((prev) => !prev)}
                aria-expanded={chatOpen}
                className={`relative inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium whitespace-nowrap transition-[transform,background-color,color] duration-300 ease-spring active:scale-[0.98] ${
                  chatOpen
                    ? 'border-accent bg-accent text-[#FAFAFA]'
                    : 'border-white/15 bg-white/[0.08] text-[#F5F5F7] hover:bg-white/[0.15]'
                }`}
              >
                <ChatCircle size={15} weight="light" />
                <span className="hidden sm:inline">Chat</span>
                {unreadChat > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 font-mono text-[10px] text-[#FAFAFA]">
                    {unreadChat}
                  </span>
                )}
              </button>
            </div>
          )}
        </BezelCard>

        {/* Floating Duo Mini Chat Drawer Overlay (viewport-safe bottom sheet on mobile) */}
        {mode === 'duo' && chatOpen && (
          <div className="koma-shadow-ambient fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex max-h-[58dvh] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#161619]/95 backdrop-blur-2xl sm:inset-x-auto sm:right-6 sm:bottom-24 sm:w-80">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <span className="font-mono text-[10px] font-semibold tracking-[0.2em] text-[#F25C4B] uppercase">
                Booth Chat
              </span>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                aria-label="Close chat"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#F5F5F7]/65 transition-colors duration-300 ease-spring hover:bg-white/10 hover:text-[#F5F5F7]"
              >
                <X size={14} weight="light" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-3 text-xs sm:max-h-48">
              {messages.length === 0 ? (
                <p className="py-4 text-center text-[#F5F5F7]/50">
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
                      <span className="mb-0.5 font-mono text-[9px] text-[#F5F5F7]/50">
                        {isMine ? 'You' : msg.senderName}
                      </span>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3 py-1.5 ${
                          isMine
                            ? 'bg-accent text-[#FAFAFA]'
                            : 'bg-white/[0.1] text-[#F5F5F7]'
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
              className="flex items-center gap-1.5 border-t border-white/10 p-2.5"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value.slice(0, 280))}
                placeholder="Say hi…"
                className="min-w-0 flex-1 rounded-full border border-white/15 bg-white/[0.08] px-3.5 py-2 text-xs text-[#F5F5F7] placeholder:text-[#F5F5F7]/45 focus:border-[#F25C4B] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!chatInput.trim()}
                aria-label="Send message"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-[#FAFAFA] transition-[transform,background-color] duration-300 ease-spring hover:bg-accent-hover active:scale-[0.95] disabled:opacity-40"
              >
                <PaperPlaneTilt size={14} weight="light" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
