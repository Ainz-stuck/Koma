'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  ArrowSquareOut,
  ArrowUpRight,
  ArrowsClockwise,
  ArrowsLeftRight,
  Camera,
  Check,
  CircleNotch,
  Copy,
  FlipHorizontal,
  Microphone,
  MicrophoneSlash,
  QrCode,
  Sparkle,
  UploadSimple,
  Users,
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
import { useFocusTrap } from '@/hooks/useFocusTrap';
import {
  getCameraUnblockHint,
  type CameraErrorKind,
  type CameraFacingMode,
} from '@/lib/camera';
import {
  FACE_PROPS,
  POSE_GUIDES,
  getFacePropById,
  getPoseGuideById,
  type FaceLandmarkerHandle,
} from '@/lib/faceProps';
import {
  BOOTH_STYLES,
  SPLIT_SCENES,
  getBoothStyleById,
  getFilterById,
  getSplitSceneById,
} from '@/lib/presets';
import type { SelfieSegmenterHandle } from '@/lib/segmentation';
import { unlockAudio } from '@/lib/sound';
import type {
  BoothSettings,
  BoothStyleId,
  CaptureMode,
  FacePropId,
  LayoutId,
  Participant,
} from '@/types/booth';

export interface BoothLobbyProps {
  mode: 'solo' | 'duo';
  settings: BoothSettings;
  onUpdateSettings: (partial: Partial<BoothSettings>) => void;
  localStream: MediaStream | null;
  cameraError?: string | null;
  cameraErrorKind?: CameraErrorKind | null;
  retryBlockedCount?: number;
  switchError?: string | null;
  devices: MediaDeviceInfo[];
  selectedDeviceId?: string;
  onSelectDevice: (deviceId: string) => void;
  facingMode?: CameraFacingMode;
  onFlipCamera?: () => void;
  switchingCamera?: boolean;
  onRetryCamera?: () => void;
  mirror: boolean;
  onToggleMirror: () => void;
  segmenter: SelfieSegmenterHandle | null;
  segmenterStatus: 'idle' | 'loading' | 'ready' | 'unavailable';
  // Profile identity
  userName?: string;
  userCity?: string;
  onUpdateProfile?: (profile: { name: string; city: string }) => void;
  // Local AR Face Props
  faceProp?: FacePropId;
  onSelectFaceProp?: (prop: FacePropId) => void;
  faceLandmarker?: FaceLandmarkerHandle | null;
  faceLandmarkerStatus?: 'idle' | 'loading' | 'ready' | 'unavailable';
  // Solo callbacks
  onStartSolo?: () => void;
  onSwitchToUpload?: () => void;
  // Duo props
  roomCode?: string;
  connected?: boolean;
  me?: Participant | null;
  partner?: Participant | null;
  remoteStream?: MediaStream | null;
  micEnabled?: boolean;
  onToggleMic?: () => void;
  onSwapSeats?: () => void;
  onToggleReady?: (ready: boolean) => void;
}

const LAYOUT_OPTIONS: Array<{
  id: LayoutId;
  label: string;
  desc: string;
}> = [
  { id: 'strip-1x4', label: '1×4', desc: 'Classic 4-cut' },
  { id: 'grid-2x2', label: '2×2', desc: 'Square 4-grid' },
  { id: 'strip-1x3', label: '1×3', desc: 'Tall 3-cut' },
  { id: 'polaroid-1x1', label: 'Polaroid', desc: 'Single instant' },
  { id: 'newspaper-front', label: 'Newspaper', desc: '3-cut broadsheet' },
  { id: 'magazine-cover', label: 'Magazine', desc: '1-cut cover' },
];

export function BoothLobby({
  mode,
  settings,
  onUpdateSettings,
  localStream,
  cameraError,
  cameraErrorKind = null,
  retryBlockedCount = 0,
  switchError,
  devices,
  selectedDeviceId,
  onSelectDevice,
  facingMode = 'user',
  onFlipCamera,
  switchingCamera = false,
  onRetryCamera,
  mirror,
  onToggleMirror,
  segmenter,
  segmenterStatus,
  userName = '',
  userCity = '',
  onUpdateProfile,
  faceProp = 'none',
  onSelectFaceProp,
  faceLandmarker = null,
  faceLandmarkerStatus = 'idle',
  onStartSolo,
  onSwitchToUpload,
  roomCode,
  connected = true,
  me,
  partner,
  remoteStream,
  micEnabled = false,
  onToggleMic,
  onSwapSeats,
  onToggleReady,
}: BoothLobbyProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const qrPopoverRef = useRef<HTMLDivElement | null>(null);
  const qrTriggerRef = useRef<HTMLButtonElement | null>(null);

  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'setup' | 'look' | 'tag'>('setup');
  const [liveStatus, setLiveStatus] = useState<string>('');
  const [isCoarsePointer, setIsCoarsePointer] = useState<boolean>(false);
  const [unblockHint, setUnblockHint] = useState<string>(
    'Click the site settings icon in the address bar → allow Camera (or Reset permission), then tap Retry.'
  );

  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      setUnblockHint(getCameraUnblockHint(navigator.userAgent));
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(pointer: coarse)');
    const sync = () => setIsCoarsePointer(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const selectableDevices = useMemo(
    () => devices.filter((device) => device.deviceId.length > 0),
    [devices]
  );

  const showFlipCamera =
    Boolean(localStream) &&
    Boolean(onFlipCamera) &&
    (selectableDevices.length > 1 || devices.length > 1 || isCoarsePointer);

  const closeQr = useCallback(() => setQrOpen(false), []);
  useFocusTrap(qrPopoverRef, qrOpen, {
    onEscape: closeQr,
    returnFocusRef: qrTriggerRef,
  });

  const LOBBY_TABS = ['setup', 'look', 'tag'] as const;
  const handleLobbyTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIdx = (idx + 1) % LOBBY_TABS.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIdx = (idx - 1 + LOBBY_TABS.length) % LOBBY_TABS.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = LOBBY_TABS.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      const nextTab = LOBBY_TABS[nextIdx];
      setActiveTab(nextTab);
      document.getElementById(`booth-tab-${nextTab}`)?.focus();
    }
  };

  const styleDef = useMemo(
    () => getBoothStyleById(settings.style),
    [settings.style]
  );
  const filterDef = useMemo(
    () => getFilterById(styleDef.filter),
    [styleDef.filter]
  );
  const sceneDef = useMemo(
    () => getSplitSceneById(settings.splitScene),
    [settings.splitScene]
  );
  const facePropDef = useMemo(() => getFacePropById(faceProp), [faceProp]);
  const poseGuideDef = useMemo(
    () => getPoseGuideById(settings.poseGuide),
    [settings.poseGuide]
  );

  const activeLookCount =
    (faceProp !== 'none' ? 1 : 0) +
    (settings.poseGuide !== 'none' ? 1 : 0) +
    (settings.splitScene !== 'none' ? 1 : 0);

  const mySeat: 0 | 1 = mode === 'duo' ? (me?.seat ?? 0) : 0;
  const showSegmentedCanvas =
    Boolean(localStream) &&
    settings.useAiBg &&
    settings.splitScene !== 'none' &&
    segmenterStatus === 'ready' &&
    Boolean(segmenter);

  const showFacePropCanvas =
    Boolean(localStream) &&
    faceProp !== 'none' &&
    faceLandmarkerStatus === 'ready' &&
    Boolean(faceLandmarker);

  const showLiveCanvas = showSegmentedCanvas || showFacePropCanvas;

  // Attach local MediaStream to hidden/visible video element
  useEffect(() => {
    const video = localVideoRef.current;
    if (!video) return;
    if (video.srcObject !== localStream) {
      video.srcObject = localStream;
    }
    if (localStream) {
      video.play().catch(() => {});
    }
  }, [localStream, showLiveCanvas, mySeat]);

  // Attach remote MediaStream in Duo mode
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

  // Unified live canvas preview loop for AI background cutout and/or AR face props
  useLiveCanvasPreview({
    enabled: showLiveCanvas,
    videoRef: localVideoRef,
    canvasRef: liveCanvasRef,
    targetWidth: mode === 'duo' ? 480 : 720,
    targetHeight: mode === 'duo' ? 640 : 540,
    mirror,
    showSegmented: showSegmentedCanvas,
    segmenter,
    splitScene: settings.splitScene,
    side: mode === 'solo' ? 'full' : mySeat === 0 ? 'left' : 'right',
    showFaceProp: showFacePropCanvas,
    faceLandmarker,
    faceProp,
  });

  const inviteUrl =
    typeof window !== 'undefined' && roomCode
      ? `${window.location.origin}/room/${roomCode}`
      : roomCode
        ? `/room/${roomCode}`
        : '';

  // Announce partner & AR/AI status changes to screen readers
  const prevPartnerConnectedRef = useRef<boolean | undefined>(undefined);
  const prevPartnerReadyRef = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    if (mode !== 'duo') return;
    const isConnected = Boolean(partner?.connected);
    const isReady = Boolean(partner?.ready);
    if (
      prevPartnerConnectedRef.current !== undefined &&
      prevPartnerConnectedRef.current !== isConnected
    ) {
      setLiveStatus(
        isConnected
          ? `${partner?.name || 'Partner'} joined the Duo room.`
          : 'Partner disconnected from the Duo room.'
      );
    } else if (
      prevPartnerReadyRef.current !== undefined &&
      prevPartnerReadyRef.current !== isReady &&
      isConnected
    ) {
      setLiveStatus(
        isReady
          ? `${partner?.name || 'Partner'} is ready to shoot.`
          : `${partner?.name || 'Partner'} canceled ready status.`
      );
    }
    prevPartnerConnectedRef.current = isConnected;
    prevPartnerReadyRef.current = isReady;
  }, [mode, partner?.connected, partner?.ready, partner?.name]);

  // Lock background scroll while full-screen QR modal sheet is open
  useEffect(() => {
    if (!qrOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [qrOpen]);

  // Generate QR code lazily when popover opens
  useEffect(() => {
    if (!qrOpen || !inviteUrl) return;
    let cancelled = false;
    import('qrcode')
      .then((mod) =>
        mod.default.toDataURL(inviteUrl, {
          margin: 1,
          width: 220,
          color: { dark: '#111113', light: '#FAFAFA' },
        })
      )
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [qrOpen, inviteUrl]);

  const handleCopyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setLiveStatus('Duo room invite link copied to clipboard.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback copy if clipboard API blocked
      setCopied(false);
    }
  };

  const handleSelectStyle = (styleId: BoothStyleId) => {
    if (styleId === 'upload' && mode === 'solo' && onSwitchToUpload) {
      onSwitchToUpload();
      return;
    }
    const def = getBoothStyleById(styleId);
    onUpdateSettings({
      style: styleId,
      splitScene: def.splitScene,
      posePrompts: def.posePrompts,
    });
  };

  const renderLocalPane = () => {
    const myDisplayName =
      userName.trim() ||
      (me?.name && me.name !== 'Host' && me.name !== 'Guest'
        ? me.name
        : 'You');
    const myDisplayCity = userCity.trim() || me?.city || '';
    const myBadgeText =
      mode === 'duo'
        ? `${myDisplayName}${myDisplayCity ? ` · ${myDisplayCity}` : ''} (${mySeat === 0 ? 'Left' : 'Right'})`
        : myDisplayName !== 'You'
          ? `${myDisplayName}${myDisplayCity ? ` · ${myDisplayCity}` : ''}`
          : 'Live Viewfinder';

    return (
      <div className="relative h-full w-full overflow-hidden bg-darkroom">
        {/* Keep live video mounted even when unified live canvas is shown */}
        <video
          ref={localVideoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full object-cover transition-opacity duration-300 ease-spring ${
            showLiveCanvas
              ? 'pointer-events-none absolute inset-0 opacity-0'
              : 'opacity-100'
          }`}
          style={{
            transform: mirror ? 'scaleX(-1)' : undefined,
            filter: filterDef.cssFilter,
          }}
        />

        {showLiveCanvas && (
          <canvas
            ref={liveCanvasRef}
            className="h-full w-full object-cover"
            style={{ filter: filterDef.cssFilter }}
          />
        )}

        {/* Subtle split-scene ambient edge tint when not using AI cutout */}
        {!showSegmentedCanvas && settings.splitScene !== 'none' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-20 mix-blend-soft-light"
            style={{
              background: `linear-gradient(135deg, ${sceneDef.previewColors[0]}, ${sceneDef.previewColors[1]})`,
            }}
          />
        )}

        {!localStream && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 overflow-y-auto bg-darkroom/95 px-4 pt-12 pb-11 text-center text-[#F5F5F7] sm:gap-3 sm:px-5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] sm:h-12 sm:w-12">
              <Camera size={22} weight="light" className="text-[#F25C4B]" />
            </div>

            {cameraError ? (
              <>
                <div className="max-w-xs space-y-1">
                  <p className="text-sm font-semibold text-[#F5F5F7]">
                    {cameraErrorKind === 'permission-denied'
                      ? 'Camera permission blocked'
                      : cameraErrorKind === 'not-found'
                        ? 'No camera found'
                        : cameraErrorKind === 'in-use'
                          ? 'Camera is busy'
                          : cameraErrorKind === 'insecure-context'
                            ? 'HTTPS required for camera'
                            : 'Camera unavailable'}
                  </p>
                  <p className="text-xs leading-relaxed text-[#F5F5F7]/80">
                    {cameraError}
                  </p>
                </div>

                {cameraErrorKind === 'permission-denied' && (
                  <p className="max-w-xs rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-[11px] leading-relaxed text-[#F5F5F7]/85">
                    {unblockHint}
                  </p>
                )}

                {cameraErrorKind === 'permission-denied' &&
                  retryBlockedCount > 0 && (
                    <p
                      role="status"
                      aria-live="polite"
                      className="max-w-xs text-[11px] font-medium text-amber-300"
                    >
                      Still blocked by your browser — allow Camera in your
                      browser&apos;s site settings above.
                    </p>
                  )}

                <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                  {onRetryCamera && (
                    <IslandButton
                      variant="coral"
                      size="sm"
                      onClick={onRetryCamera}
                      leadingIcon={<ArrowsClockwise size={14} weight="light" />}
                    >
                      Retry Camera
                    </IslandButton>
                  )}

                  {cameraErrorKind === 'permission-denied' && (
                    <button
                      type="button"
                      onClick={() => window.location.reload()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3.5 py-2 text-xs font-medium text-[#F5F5F7] transition-colors duration-200 hover:bg-white/15"
                    >
                      Reload Page
                    </button>
                  )}

                  {mode === 'solo' && onSwitchToUpload && (
                    <button
                      type="button"
                      onClick={onSwitchToUpload}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3.5 py-2 text-xs font-medium text-[#F5F5F7] transition-colors duration-200 hover:bg-white/15"
                    >
                      <UploadSimple size={14} weight="light" />
                      <span>Upload Photos</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p className="max-w-xs text-sm font-medium text-[#F5F5F7]/90">
                Requesting studio camera access…
              </p>
            )}
          </div>
        )}

        {/* Seat badge: solid darkroom pill without scroll-repainting blur */}
        <div className="pointer-events-none absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-full border border-white/12 bg-darkroom/90 px-2.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.06em] text-[#F5F5F7] sm:bottom-3 sm:left-3 sm:max-w-[calc(100%-1.5rem)] sm:px-3 sm:py-1">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
          <span className="min-w-0 truncate">{myBadgeText}</span>
          {mode === 'duo' && me?.ready && (
            <span className="ml-0.5 shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-[#FAFAFA] sm:ml-1">
              READY
            </span>
          )}
        </div>
      </div>
    );
  };

  const renderRemotePane = () => {
    const partnerSeatLabel = mySeat === 0 ? 'Right' : 'Left';
    const hasPartner = Boolean(partner && partner.connected);
    const partnerLabel = partner?.city
      ? `${partner.name} · ${partner.city}`
      : (partner?.name ?? 'Partner');

    return (
      <div className="relative h-full w-full overflow-hidden bg-[#141417]">
        {remoteStream ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="h-full w-full object-cover"
            style={{
              transform: partner?.mirrored === false ? undefined : 'scaleX(-1)',
              filter: filterDef.cssFilter,
            }}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-4 text-center text-[#F5F5F7]/85">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-white/[0.05]">
              <Users size={20} weight="light" className="text-[#F25C4B]" />
            </div>
            <p className="font-display text-sm font-medium tracking-tight">
              {hasPartner
                ? `${partnerLabel} connecting video…`
                : 'Waiting for partner…'}
            </p>
            {roomCode && !hasPartner && (
              <p className="font-mono text-[11px] tracking-[0.24em] text-[#F5F5F7]/55">
                CODE {roomCode}
              </p>
            )}
          </div>
        )}

        <div className="pointer-events-none absolute right-2 bottom-2 flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-full border border-white/12 bg-darkroom/90 px-2.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.06em] text-[#F5F5F7] sm:right-3 sm:bottom-3 sm:max-w-[calc(100%-1.5rem)] sm:px-3 sm:py-1">
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              hasPartner ? 'bg-emerald-400' : 'animate-pulse bg-amber-400'
            }`}
          />
          <span className="min-w-0 truncate">
            {hasPartner
              ? `${partnerLabel} (${partnerSeatLabel})`
              : `Open Seat (${partnerSeatLabel})`}
          </span>
          {partner?.ready && (
            <span className="ml-0.5 shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-[#FAFAFA] sm:ml-1">
              READY
            </span>
          )}
        </div>
      </div>
    );
  };

  const bothReady =
    mode === 'duo' && Boolean(me?.ready) && Boolean(partner?.ready);

  return (
    <div className="mx-auto min-h-[100dvh] max-w-6xl px-3.5 pt-[calc(5rem+env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-[calc(6rem+env(safe-area-inset-top))] sm:pb-16">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveStatus}
      </div>
      {/* STUDIO SUB-HEADER (SOLO) OR DUO ROOM COMMAND STRIP */}
      {mode === 'duo' && roomCode ? (
        <Reveal>
          <BezelCard
            variant="light"
            radius="xl"
            className="mb-6"
            innerClassName="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2.5 rounded-full border border-line bg-subtle px-3.5 py-1.5">
                <span className="font-mono text-[10px] tracking-[0.2em] text-muted uppercase">
                  Room
                </span>
                <span className="font-mono text-sm font-semibold tracking-[0.24em] text-ink sm:text-base">
                  {roomCode}
                </span>
              </div>

              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3.5 py-2 text-xs font-medium whitespace-nowrap text-ink transition-[transform,background-color,color] duration-300 ease-spring hover:bg-subtle active:scale-[0.98]"
              >
                {copied ? (
                  <>
                    <Check
                      size={15}
                      weight="light"
                      className="text-emerald-600 dark:text-emerald-400"
                    />
                    <span>Copied Link</span>
                  </>
                ) : (
                  <>
                    <Copy size={15} weight="light" className="text-muted" />
                    <span>Copy Invite Link</span>
                  </>
                )}
              </button>

              {/* QR Invite Trigger (modal sheet renders outside Reveal to stay viewport-fixed) */}
              <button
                ref={qrTriggerRef}
                type="button"
                onClick={() => setQrOpen((prev) => !prev)}
                aria-expanded={qrOpen}
                aria-controls="duo-qr-popover"
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-[transform,background-color,color] duration-300 ease-spring active:scale-[0.98] ${
                  qrOpen
                    ? 'border-ink bg-ink text-canvas'
                    : 'border-line-strong bg-surface text-ink hover:bg-subtle'
                }`}
              >
                <QrCode size={15} weight="light" aria-hidden="true" />
                <span>QR Invite</span>
              </button>

              {process.env.NODE_ENV !== 'production' && (
                <a
                  href={`/room/${roomCode}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent/10 px-3.5 py-2 text-xs font-medium whitespace-nowrap text-accent-fg transition-[transform,background-color] duration-300 ease-spring hover:bg-accent/15 active:scale-[0.98]"
                >
                  <ArrowSquareOut size={15} weight="light" />
                  <span>Test Duo in 2nd Tab</span>
                </a>
              )}
            </div>

            {/* Partner presence + Swap Seats + Mic */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-line bg-subtle px-3.5 py-1.5 text-xs font-medium text-ink">
                <span
                  className={`h-2 w-2 rounded-full ${
                    !connected
                      ? 'bg-accent'
                      : partner?.connected
                        ? 'bg-emerald-500'
                        : 'animate-pulse bg-amber-500'
                  }`}
                />
                <span>
                  {!connected
                    ? 'Reconnecting…'
                    : partner?.connected
                      ? `${partner.name}${partner.city ? ` · ${partner.city}` : ''} connected`
                      : 'Waiting for partner'}
                </span>
                {partner?.ready && (
                  <span className="rounded-full bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FAFAFA]">
                    Ready
                  </span>
                )}
              </div>

              {onSwapSeats && (
                <button
                  type="button"
                  onClick={onSwapSeats}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3.5 py-1.5 text-xs font-medium whitespace-nowrap text-ink transition-[transform,background-color] duration-300 ease-spring hover:bg-subtle active:scale-[0.98]"
                  title="Swap Left and Right seats"
                >
                  <ArrowsLeftRight size={15} weight="light" />
                  <span>Swap Seats</span>
                </button>
              )}

              {onToggleMic && (
                <button
                  type="button"
                  onClick={onToggleMic}
                  aria-pressed={micEnabled}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-[transform,background-color,color] duration-300 ease-spring active:scale-[0.98] ${
                    micEnabled
                      ? 'border-ink bg-ink text-canvas'
                      : 'border-line-strong bg-surface text-muted hover:bg-subtle hover:text-ink'
                  }`}
                >
                  {micEnabled ? (
                    <Microphone
                      size={15}
                      weight="light"
                      className="text-[#F25C4B] dark:text-accent"
                    />
                  ) : (
                    <MicrophoneSlash size={15} weight="light" />
                  )}
                  <span>{micEnabled ? 'Mic On' : 'Mic Off'}</span>
                </button>
              )}
            </div>
          </BezelCard>
        </Reveal>
      ) : (
        <Reveal>
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <Eyebrow>Solo Studio · Viewfinder Check</Eyebrow>
              <h1 className="mt-2.5 font-display text-3xl font-semibold tracking-[-0.025em] text-ink sm:text-4xl">
                Compose your strip
              </h1>
            </div>
            <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
              {styleDef.name} · {filterDef.name}
            </p>
          </div>
        </Reveal>
      )}

      {/* MAIN LOBBY GRID: VIEWFINDER + SETTINGS */}
      <div className="grid items-start gap-6 lg:grid-cols-[1.22fr_0.78fr]">
        {/* Left: Machined Viewfinder & Primary Shutter CTA */}
        <Reveal delayMs={60} className="space-y-4">
          <BezelCard
            variant="dark"
            radius="2xl"
            innerClassName="p-2.5 sm:p-3"
          >
            {/* Viewfinder Aperture */}
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-white/10 bg-darkroom">
              {mode === 'duo' ? (
                <div className="grid h-full w-full grid-cols-2">
                  {mySeat === 0 ? (
                    <>
                      {renderLocalPane()}
                      {renderRemotePane()}
                    </>
                  ) : (
                    <>
                      {renderRemotePane()}
                      {renderLocalPane()}
                    </>
                  )}
                  {/* Subtle seam guide */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/25"
                  />
                </div>
              ) : (
                renderLocalPane()
              )}

              {/* Non-Captured SVG Pose Guide Overlay */}
              <PoseGuideOverlay
                guideId={settings.poseGuide}
                badgeSuffix=" · Guide"
              />

              {/* Subtle viewfinder corner reticle ticks */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-3.5"
              >
                <span className="absolute top-0 left-0 h-4 w-4 border-t border-l border-white/45" />
                <span className="absolute top-0 right-0 h-4 w-4 border-t border-r border-white/45" />
                <span className="absolute bottom-0 left-0 h-4 w-4 border-b border-l border-white/45" />
                <span className="absolute right-0 bottom-0 h-4 w-4 border-r border-b border-white/45" />
              </div>

              {/* Top overlay pill showing active style & filter */}
              <div
                className={`pointer-events-none absolute top-3.5 left-3.5 flex items-center gap-1.5 rounded-full border border-white/12 bg-darkroom/90 px-2.5 py-1 font-mono text-[10px] tracking-[0.12em] text-[#F5F5F7] uppercase sm:gap-2 sm:px-3 sm:tracking-[0.16em] ${
                  settings.poseGuide !== 'none'
                    ? 'max-w-[46%] sm:max-w-[52%]'
                    : 'max-w-[calc(100%-1.75rem)]'
                }`}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: styleDef.accent }}
                />
                <span className="min-w-0 truncate">{styleDef.name}</span>
                <span className="hidden text-[#F5F5F7]/40 sm:inline">·</span>
                <span className="hidden shrink-0 text-[#F5F5F7]/80 sm:inline">
                  {filterDef.name}
                </span>
              </div>
            </div>

            {/* Camera toolbar: Mirror + Device selector + AI status */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#F5F5F7]/80">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleMirror}
                  aria-pressed={mirror}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-medium whitespace-nowrap transition-[transform,background-color,color] duration-300 ease-spring active:scale-[0.98] ${
                    mirror
                      ? 'border-white/20 bg-white/[0.14] text-[#F5F5F7]'
                      : 'border-white/10 bg-white/[0.05] text-[#F5F5F7]/65 hover:bg-white/[0.1] hover:text-[#F5F5F7]'
                  }`}
                >
                  <FlipHorizontal size={15} weight="light" />
                  <span>{mirror ? 'Mirrored' : 'Normal'}</span>
                </button>

                {showFlipCamera && (
                  <button
                    type="button"
                    onClick={onFlipCamera}
                    disabled={switchingCamera}
                    aria-label={
                      facingMode === 'environment'
                        ? 'Switch to front camera'
                        : 'Switch to back camera'
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-medium whitespace-nowrap transition-[transform,background-color,color,opacity] duration-300 ease-spring active:scale-[0.98] disabled:cursor-wait disabled:opacity-60 ${
                      facingMode === 'environment'
                        ? 'border-white/25 bg-white/15 text-[#F5F5F7]'
                        : 'border-white/15 bg-white/8 text-[#F5F5F7]/85 hover:bg-white/15 hover:text-[#F5F5F7]'
                    }`}
                  >
                    {switchingCamera ? (
                      <CircleNotch
                        size={15}
                        weight="light"
                        className="animate-spin"
                      />
                    ) : (
                      <ArrowsClockwise size={15} weight="light" />
                    )}
                    <span>
                      {switchingCamera
                        ? 'Switching…'
                        : facingMode === 'environment'
                          ? 'Front Cam'
                          : 'Back Cam'}
                    </span>
                  </button>
                )}

                {selectableDevices.length > 0 && (
                  <select
                    aria-label="Select camera"
                    value={selectedDeviceId || ''}
                    disabled={switchingCamera}
                    onChange={(e) => onSelectDevice(e.target.value)}
                    className="max-w-[155px] truncate rounded-full border border-white/15 bg-white/[0.08] px-3 py-1.5 text-xs text-[#F5F5F7] transition-colors duration-300 ease-spring focus:border-[#F25C4B] focus:outline-none disabled:cursor-wait disabled:opacity-60 sm:max-w-[210px] sm:px-3.5"
                  >
                    {selectableDevices.map((device, idx) => (
                      <option
                        key={device.deviceId}
                        value={device.deviceId}
                        className="bg-darkroom text-[#F5F5F7]"
                      >
                        {device.label || `Camera ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {faceProp !== 'none' && (
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 font-mono text-[11px]">
                    {faceLandmarkerStatus === 'loading' && (
                      <>
                        <CircleNotch
                          size={14}
                          weight="light"
                          className="animate-spin text-[#F25C4B]"
                        />
                        <span className="text-[#F5F5F7]/85">
                          Loading AR prop…
                        </span>
                      </>
                    )}
                    {faceLandmarkerStatus === 'ready' && (
                      <>
                        <Sparkle
                          size={14}
                          weight="light"
                          className="text-emerald-400"
                        />
                        <span className="text-emerald-300">AR Prop Live</span>
                      </>
                    )}
                    {faceLandmarkerStatus === 'unavailable' && (
                      <span className="text-amber-300">
                        AR prop unavailable
                      </span>
                    )}
                  </div>
                )}

                {settings.useAiBg && settings.splitScene !== 'none' && (
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 font-mono text-[11px]">
                    {segmenterStatus === 'loading' && (
                      <>
                        <CircleNotch
                          size={14}
                          weight="light"
                          className="animate-spin text-[#F25C4B]"
                        />
                        <span className="text-[#F5F5F7]/85">
                          Loading AI cutout…
                        </span>
                      </>
                    )}
                    {segmenterStatus === 'ready' && (
                      <>
                        <Sparkle
                          size={14}
                          weight="light"
                          className="text-emerald-400"
                        />
                        <span className="text-emerald-300">
                          AI Backdrop Live
                        </span>
                      </>
                    )}
                    {segmenterStatus === 'unavailable' && (
                      <span className="text-amber-300">
                        AI cutout unavailable, using split-screen tint
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {switchError && (
              <p
                role="status"
                aria-live="polite"
                className="mt-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200"
              >
                {switchError}
              </p>
            )}
          </BezelCard>

          {/* Primary Shutter Action Row */}
          <div className="flex flex-wrap items-center gap-3">
            {mode === 'duo' ? (
              <IslandButton
                variant={me?.ready ? 'ink' : 'coral'}
                size="lg"
                disabled={
                  !connected ||
                  switchingCamera ||
                  (!me?.ready && !localStream)
                }
                onClick={() => {
                  unlockAudio();
                  onToggleReady?.(!me?.ready);
                }}
                className={`flex-1 justify-between ${
                  me?.ready
                    ? '!bg-emerald-700 !text-[#FAFAFA] hover:!bg-emerald-800 !shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_18px_36px_-16px_rgba(4,120,87,0.42)]'
                    : ''
                }`}
                icon={
                  me?.ready ? (
                    <Check size={17} weight="light" />
                  ) : (
                    <ArrowUpRight size={17} weight="light" />
                  )
                }
              >
                {bothReady ? (
                  'Both Ready, Opening Curtain…'
                ) : me?.ready ? (
                  partner?.connected ? (
                    <>
                      <span className="sm:hidden">
                        Ready! Waiting… (Tap to cancel)
                      </span>
                      <span className="hidden sm:inline">
                        Ready! Waiting for {partner.name}… (Click to cancel)
                      </span>
                    </>
                  ) : (
                    'Ready! Share code to invite partner…'
                  )
                ) : (
                  "I'm Ready"
                )}
              </IslandButton>
            ) : (
              <>
                <IslandButton
                  variant="coral"
                  size="lg"
                  disabled={!localStream || switchingCamera}
                  onClick={() => {
                    unlockAudio();
                    onStartSolo?.();
                  }}
                  className="w-full justify-between sm:w-auto sm:flex-1"
                  leadingIcon={<Camera size={18} weight="light" />}
                  icon={<ArrowUpRight size={17} weight="light" />}
                >
                  Enter Booth
                </IslandButton>

                {onSwitchToUpload && (
                  <IslandButton
                    variant="light"
                    size="lg"
                    onClick={onSwitchToUpload}
                    className="w-full sm:w-auto"
                    leadingIcon={
                      <UploadSimple
                        size={17}
                        weight="light"
                        className="text-accent-fg"
                      />
                    }
                  >
                    Upload Photos
                  </IslandButton>
                )}
              </>
            )}
          </div>
        </Reveal>

        {/* Right: 3-Tab Segmented Booth Settings Panel */}
        <Reveal delayMs={120}>
          <BezelCard
            as="aside"
            variant="light"
            radius="2xl"
            innerClassName="space-y-5 p-4 sm:p-6"
          >
            {/* Segmented Tab Bar */}
            <div
              role="tablist"
              aria-label="Booth settings sections"
              className="grid grid-cols-3 gap-1 rounded-full border border-line bg-subtle p-1"
            >
              <button
                type="button"
                role="tab"
                id="booth-tab-setup"
                aria-selected={activeTab === 'setup'}
                aria-controls="booth-panel-setup"
                tabIndex={activeTab === 'setup' ? 0 : -1}
                onClick={() => setActiveTab('setup')}
                onKeyDown={(e) => handleLobbyTabKeyDown(e, 0)}
                className={`min-h-[38px] rounded-full px-1.5 py-2 text-[11px] font-medium whitespace-nowrap transition-[background-color,color] duration-300 ease-spring sm:px-2.5 sm:text-xs ${
                  activeTab === 'setup'
                    ? 'bg-ink text-canvas'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Setup
              </button>

              <button
                type="button"
                role="tab"
                id="booth-tab-look"
                aria-selected={activeTab === 'look'}
                aria-controls="booth-panel-look"
                tabIndex={activeTab === 'look' ? 0 : -1}
                onClick={() => setActiveTab('look')}
                onKeyDown={(e) => handleLobbyTabKeyDown(e, 1)}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1 rounded-full px-1.5 py-2 text-[11px] font-medium whitespace-nowrap transition-[background-color,color] duration-300 ease-spring sm:gap-1.5 sm:px-2.5 sm:text-xs ${
                  activeTab === 'look'
                    ? 'bg-ink text-canvas'
                    : 'text-muted hover:text-ink'
                }`}
              >
                <span>Look &amp; AR</span>
                {activeLookCount > 0 && (
                  <span
                    className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] leading-none font-semibold ${
                      activeTab === 'look'
                        ? 'bg-accent text-[#FAFAFA]'
                        : 'bg-accent/15 text-accent-fg'
                    }`}
                  >
                    {activeLookCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="tab"
                id="booth-tab-tag"
                aria-selected={activeTab === 'tag'}
                aria-controls="booth-panel-tag"
                tabIndex={activeTab === 'tag' ? 0 : -1}
                onClick={() => setActiveTab('tag')}
                onKeyDown={(e) => handleLobbyTabKeyDown(e, 2)}
                className={`min-h-[38px] rounded-full px-1.5 py-2 text-[11px] font-medium whitespace-nowrap transition-[background-color,color] duration-300 ease-spring sm:px-2.5 sm:text-xs ${
                  activeTab === 'tag'
                    ? 'bg-ink text-canvas'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Tag<span className="hidden min-[380px]:inline"> &amp; Prompts</span>
              </button>
            </div>

            {/* TAB 1: SETUP */}
            {activeTab === 'setup' && (
              <div
                id="booth-panel-setup"
                role="tabpanel"
                aria-labelledby="booth-tab-setup"
                className="space-y-5"
              >
                {/* Booth Style Pills */}
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="font-mono text-[10px] font-semibold tracking-[0.22em] text-muted uppercase">
                      Booth Style
                    </h2>
                    <span className="text-xs font-medium text-ink">
                      {styleDef.name}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {BOOTH_STYLES.filter(
                      (s) => mode === 'solo' || s.id !== 'upload'
                    ).map((style) => {
                      const active = settings.style === style.id;
                      return (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() => handleSelectStyle(style.id)}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-[transform,background-color,color,border-color] duration-300 ease-spring active:scale-[0.98] ${
                            active
                              ? 'border-ink bg-ink text-canvas'
                              : 'border-line bg-subtle text-ink hover:border-line-strong'
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full ring-1 ring-white/40"
                            style={{ backgroundColor: style.accent }}
                          />
                          <span>{style.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Strip Layout Picker */}
                <div className="border-t border-line pt-5">
                  <h2 className="font-mono text-[10px] font-semibold tracking-[0.22em] text-muted uppercase">
                    Strip Layout
                  </h2>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {LAYOUT_OPTIONS.map((opt) => {
                      const active = settings.layout === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdateSettings({ layout: opt.id })}
                          className={`flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-2.5 text-center transition-[transform,background-color,color,border-color] duration-300 ease-spring active:scale-[0.98] ${
                            active
                              ? 'border-accent/55 bg-accent/10 text-ink'
                              : 'border-line bg-subtle text-muted hover:border-line-strong hover:text-ink'
                          }`}
                        >
                          <LayoutMiniIcon layout={opt.id} active={active} />
                          <span className="font-mono text-[11px] font-semibold whitespace-nowrap">
                            {opt.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Capture Mode & Countdown */}
                <div className="grid grid-cols-1 gap-3 border-t border-line pt-5 min-[420px]:grid-cols-2">
                  <div>
                    <h2 className="font-mono text-[10px] font-semibold tracking-[0.22em] text-muted uppercase">
                      Capture Mode
                    </h2>
                    <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-full border border-line bg-subtle p-1">
                      {(
                        [
                          { id: '6-pick-4', label: '6-Pick-4' },
                          { id: 'direct', label: 'Direct' },
                        ] as Array<{ id: CaptureMode; label: string }>
                      ).map((item) => {
                        const active = settings.captureMode === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() =>
                              onUpdateSettings({ captureMode: item.id })
                            }
                            className={`rounded-full px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-[background-color,color] duration-300 ease-spring ${
                              active
                                ? 'bg-ink text-canvas'
                                : 'text-muted hover:text-ink'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <h2 className="font-mono text-[10px] font-semibold tracking-[0.22em] text-muted uppercase">
                      Countdown
                    </h2>
                    <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-full border border-line bg-subtle p-1">
                      {([3, 5] as const).map((sec) => {
                        const active = settings.countdownSec === sec;
                        return (
                          <button
                            key={sec}
                            type="button"
                            onClick={() =>
                              onUpdateSettings({ countdownSec: sec })
                            }
                            className={`rounded-full px-2 py-1.5 font-mono text-xs font-medium whitespace-nowrap transition-[background-color,color] duration-300 ease-spring ${
                              active
                                ? 'bg-ink text-canvas'
                                : 'text-muted hover:text-ink'
                            }`}
                          >
                            {sec}s
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: LOOK & AR */}
            {activeTab === 'look' && (
              <div
                id="booth-panel-look"
                role="tabpanel"
                aria-labelledby="booth-tab-look"
                className="space-y-5"
              >
                {/* AR Face Props Selector */}
                {onSelectFaceProp && (
                  <div>
                    <div className="flex items-center justify-between">
                      <h2 className="font-mono text-[10px] font-semibold tracking-[0.22em] text-muted uppercase">
                        AR Face Props
                      </h2>
                      <span className="text-[11px] font-medium text-ink">
                        {facePropDef.name}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {FACE_PROPS.map((prop) => {
                        const active = faceProp === prop.id;
                        return (
                          <button
                            key={prop.id}
                            type="button"
                            onClick={() => onSelectFaceProp(prop.id)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-[transform,background-color,color,border-color] duration-300 ease-spring active:scale-[0.98] ${
                              active
                                ? 'border-ink bg-ink text-canvas'
                                : 'border-line bg-subtle text-ink hover:border-line-strong'
                            }`}
                          >
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/40"
                              style={{ backgroundColor: prop.swatch }}
                            />
                            <span>{prop.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    {faceProp !== 'none' &&
                      faceLandmarkerStatus === 'loading' && (
                        <p className="mt-2.5 flex items-center gap-1.5 font-mono text-[11px] text-muted">
                          <CircleNotch
                            size={13}
                            weight="light"
                            className="animate-spin text-accent-fg"
                          />
                          <span>Loading lightweight face tracker…</span>
                        </p>
                      )}
                    {faceProp !== 'none' &&
                      faceLandmarkerStatus === 'unavailable' && (
                        <p className="mt-2.5 font-mono text-[11px] text-accent-fg">
                          AR face props aren’t available in this browser.
                        </p>
                      )}
                  </div>
                )}

                {/* Pose Alignment Guide Selector */}
                <div
                  className={
                    onSelectFaceProp ? 'border-t border-line pt-5' : undefined
                  }
                >
                  <div className="flex items-center justify-between">
                    <h2 className="font-mono text-[10px] font-semibold tracking-[0.22em] text-muted uppercase">
                      {mode === 'duo'
                        ? 'Duo Pose Guide'
                        : 'Pose Alignment Guide'}
                    </h2>
                    <span className="text-[11px] font-medium text-ink">
                      {poseGuideDef.name}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {POSE_GUIDES.map((guide) => {
                      const active = settings.poseGuide === guide.id;
                      return (
                        <button
                          key={guide.id}
                          type="button"
                          onClick={() =>
                            onUpdateSettings({ poseGuide: guide.id })
                          }
                          className={`inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-[transform,background-color,color,border-color] duration-300 ease-spring active:scale-[0.98] ${
                            active
                              ? 'border-ink bg-ink text-canvas'
                              : 'border-line bg-subtle text-ink hover:border-line-strong'
                          }`}
                        >
                          {guide.name}
                        </button>
                      );
                    })}
                  </div>
                  {settings.poseGuide !== 'none' && (
                    <p className="mt-2 text-[11px] text-muted">
                      {poseGuideDef.hint}. Viewfinder only, never stamped on
                      photos.
                    </p>
                  )}
                </div>

                {/* Virtual Split-Scene Picker + AI Background Cutout */}
                <div className="border-t border-line pt-5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-mono text-[10px] font-semibold tracking-[0.22em] text-muted uppercase">
                      Virtual Split-Scene
                    </h2>
                    <span className="text-[11px] font-medium text-ink">
                      {sceneDef.name}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
                    {SPLIT_SCENES.map((scene) => {
                      const active = settings.splitScene === scene.id;
                      return (
                        <button
                          key={scene.id}
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              splitScene: scene.id,
                              useAiBg:
                                scene.id === 'none' ? false : settings.useAiBg,
                            })
                          }
                          className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2 text-left text-xs font-medium transition-[transform,background-color,color,border-color] duration-300 ease-spring active:scale-[0.98] ${
                            active
                              ? 'border-accent/55 bg-accent/10 text-ink'
                              : 'border-line bg-subtle text-muted hover:border-line-strong hover:text-ink'
                          }`}
                        >
                          <span
                            className="h-4 w-4 shrink-0 rounded-full ring-1 ring-ink/15"
                            style={{
                              background: `linear-gradient(135deg, ${scene.previewColors[0]} 0%, ${scene.previewColors[1]} 65%, ${scene.previewColors[2]} 100%)`,
                            }}
                          />
                          <span className="truncate">{scene.name}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* AI Background Cutout Toggle */}
                  <div className="mt-3 rounded-2xl border border-line bg-subtle px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                          <Sparkle
                            size={14}
                            weight="light"
                            className="text-accent-fg"
                          />
                          <span>AI Background Cutout</span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {settings.splitScene === 'none'
                            ? 'Choose a virtual scene above to enable cutout'
                            : 'Places you directly inside the chosen backdrop'}
                        </p>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-label="Toggle AI background cutout"
                        aria-checked={settings.useAiBg}
                        disabled={settings.splitScene === 'none'}
                        onClick={() =>
                          onUpdateSettings({ useAiBg: !settings.useAiBg })
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-300 ease-spring disabled:cursor-not-allowed disabled:opacity-40 ${
                          settings.useAiBg ? 'bg-accent' : 'bg-ink/20'
                        }`}
                      >
                        <span
                          className={`inline-block h-4.5 w-4.5 rounded-full bg-[#FAFAFA] transition-transform duration-300 ease-spring ${
                            settings.useAiBg ? 'translate-x-5.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    {settings.useAiBg && segmenterStatus === 'loading' && (
                      <p className="mt-2.5 flex items-center gap-1.5 font-mono text-[11px] text-muted">
                        <CircleNotch
                          size={13}
                          weight="light"
                          className="animate-spin text-accent-fg"
                        />
                        <span>
                          Downloading lightweight MediaPipe selfie model…
                        </span>
                      </p>
                    )}

                    {settings.useAiBg && segmenterStatus === 'unavailable' && (
                      <p className="mt-2.5 font-mono text-[11px] text-accent-fg">
                        AI cutout isn’t available in this browser. Falling back
                        smoothly to split-screen tint.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: TAG & PROMPTS */}
            {activeTab === 'tag' && (
              <div
                id="booth-panel-tag"
                role="tabpanel"
                aria-labelledby="booth-tab-tag"
                className="space-y-5"
              >
                {/* Studio Tag: Name & City Identity */}
                {onUpdateProfile && (
                  <div>
                    <div className="flex items-center justify-between">
                      <h2 className="font-mono text-[10px] font-semibold tracking-[0.22em] text-muted uppercase">
                        Your Studio Tag
                      </h2>
                      <span className="font-mono text-[10px] text-muted">
                        {mode === 'duo' ? 'Live-synced' : 'Auto-titles strip'}
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="koma-identity-name"
                          className="text-xs font-medium text-ink"
                        >
                          Your Name
                        </label>
                        <input
                          id="koma-identity-name"
                          type="text"
                          maxLength={32}
                          value={userName}
                          onChange={(e) =>
                            onUpdateProfile({
                              name: e.target.value,
                              city: userCity,
                            })
                          }
                          placeholder="e.g. Mina"
                          className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-xs font-medium text-ink transition-colors duration-300 ease-spring placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none"
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="koma-identity-city"
                          className="text-xs font-medium text-ink"
                        >
                          City
                        </label>
                        <input
                          id="koma-identity-city"
                          type="text"
                          maxLength={32}
                          value={userCity}
                          onChange={(e) =>
                            onUpdateProfile({
                              name: userName,
                              city: e.target.value,
                            })
                          }
                          placeholder="e.g. Seoul"
                          className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-xs font-medium text-ink transition-colors duration-300 ease-spring placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Pose Prompts Toggle */}
                <div
                  className={
                    onUpdateProfile ? 'border-t border-line pt-5' : undefined
                  }
                >
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-subtle px-4 py-3">
                    <div>
                      <p className="text-xs font-semibold text-ink">
                        Pose Prompts
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {mode === 'duo'
                          ? 'Synced pose ideas across both cameras'
                          : 'Playful pose cue before every shutter'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label="Toggle pose prompts"
                      aria-checked={settings.posePrompts}
                      onClick={() =>
                        onUpdateSettings({ posePrompts: !settings.posePrompts })
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-300 ease-spring ${
                        settings.posePrompts ? 'bg-accent' : 'bg-ink/20'
                      }`}
                    >
                      <span
                        className={`inline-block h-4.5 w-4.5 rounded-full bg-[#FAFAFA] transition-transform duration-300 ease-spring ${
                          settings.posePrompts
                            ? 'translate-x-5.5'
                            : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </BezelCard>
        </Reveal>
      </div>

      {/* Responsive QR Invite Modal Sheet (mounted outside Reveal for true viewport fixed positioning) */}
      {mode === 'duo' && roomCode && qrOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-darkroom/60 p-4 backdrop-blur-sm"
          onClick={() => setQrOpen(false)}
        >
          <div
            ref={qrPopoverRef}
            id="duo-qr-popover"
            role="dialog"
            aria-modal="true"
            aria-label="Scan QR code to join Duo room"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            className="koma-shadow-ambient w-full max-w-xs rounded-2xl border border-line-strong bg-surface p-5 focus:outline-none"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-base font-semibold text-ink">
                Scan to Join Duo
              </span>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                aria-label="Close QR invite"
                className="flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors duration-300 ease-spring hover:bg-subtle hover:text-ink"
              >
                <X size={15} weight="light" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-3 flex aspect-square items-center justify-center rounded-xl border border-line bg-[#FAFAFA] p-3">
              {qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrDataUrl}
                  alt={`QR code for room ${roomCode}`}
                  className="h-full w-full rounded-lg object-contain"
                />
              ) : (
                <CircleNotch
                  size={22}
                  weight="light"
                  className="animate-spin text-muted"
                />
              )}
            </div>
            <p className="mt-3 text-center font-mono text-xs font-semibold tracking-[0.26em] text-ink">
              {roomCode}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function LayoutMiniIcon({
  layout,
  active,
}: {
  layout: LayoutId;
  active: boolean;
}) {
  const cell = active ? 'bg-accent' : 'bg-ink/25';
  const frame = active ? 'ring-accent/45' : 'ring-ink/20';

  if (layout === 'strip-1x4') {
    return (
      <div
        className={`flex h-7 w-4 flex-col gap-0.5 rounded-[3px] p-0.5 ring-1 ${frame}`}
      >
        <span className={`flex-1 rounded-[1px] ${cell}`} />
        <span className={`flex-1 rounded-[1px] ${cell}`} />
        <span className={`flex-1 rounded-[1px] ${cell}`} />
        <span className={`flex-1 rounded-[1px] ${cell}`} />
      </div>
    );
  }
  if (layout === 'grid-2x2') {
    return (
      <div
        className={`grid h-7 w-7 grid-cols-2 gap-0.5 rounded-[3px] p-0.5 ring-1 ${frame}`}
      >
        <span className={`rounded-[1px] ${cell}`} />
        <span className={`rounded-[1px] ${cell}`} />
        <span className={`rounded-[1px] ${cell}`} />
        <span className={`rounded-[1px] ${cell}`} />
      </div>
    );
  }
  if (layout === 'strip-1x3') {
    return (
      <div
        className={`flex h-7 w-4.5 flex-col gap-0.5 rounded-[3px] p-0.5 ring-1 ${frame}`}
      >
        <span className={`flex-1 rounded-[1px] ${cell}`} />
        <span className={`flex-1 rounded-[1px] ${cell}`} />
        <span className={`flex-1 rounded-[1px] ${cell}`} />
      </div>
    );
  }
  if (layout === 'newspaper-front') {
    return (
      <div
        className={`flex h-7 w-5.5 flex-col gap-0.5 rounded-[3px] p-0.5 ring-1 ${frame}`}
      >
        <span className={`h-0.5 w-full rounded-[1px] ${cell}`} />
        <span className={`h-2.5 w-full rounded-[1px] ${cell}`} />
        <div className="grid flex-1 grid-cols-2 gap-0.5">
          <span className={`rounded-[1px] ${cell}`} />
          <span className={`rounded-[1px] ${cell}`} />
        </div>
      </div>
    );
  }
  if (layout === 'magazine-cover') {
    return (
      <div
        className={`relative flex h-7 w-5.5 flex-col justify-between rounded-[3px] p-0.5 ring-1 ${frame}`}
      >
        <span className={`h-1 w-full rounded-[1px] ${cell}`} />
        <span className={`my-0.5 flex-1 rounded-[1px] ${cell} opacity-55`} />
        <span className={`h-0.5 w-2/3 rounded-[1px] ${cell}`} />
      </div>
    );
  }
  return (
    <div
      className={`flex h-7 w-6 flex-col rounded-[3px] p-0.5 pb-1.5 ring-1 ${frame}`}
    >
      <span className={`flex-1 rounded-[1px] ${cell}`} />
    </div>
  );
}
