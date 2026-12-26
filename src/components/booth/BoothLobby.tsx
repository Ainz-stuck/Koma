'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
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
import {
  BezelCard,
  Eyebrow,
  IslandButton,
  Reveal,
} from '@/components/ui/StudioPrimitives';
import { drawSourceCover } from '@/lib/camera';
import {
  FACE_PROPS,
  POSE_GUIDES,
  drawFaceProp,
  getFacePropById,
  getPoseGuideById,
  getPoseGuideMarkup,
  type FaceLandmarkerHandle,
} from '@/lib/faceProps';
import {
  BOOTH_STYLES,
  SPLIT_SCENES,
  getBoothStyleById,
  getFilterById,
  getSplitSceneById,
} from '@/lib/presets';
import {
  renderSegmentedScene,
  type SelfieSegmenterHandle,
} from '@/lib/segmentation';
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
  devices: MediaDeviceInfo[];
  selectedDeviceId?: string;
  onSelectDevice: (deviceId: string) => void;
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
  devices,
  selectedDeviceId,
  onSelectDevice,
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

  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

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
  const poseGuideMarkup = useMemo(
    () => getPoseGuideMarkup(settings.poseGuide),
    [settings.poseGuide]
  );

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
  useEffect(() => {
    if (!showLiveCanvas) return;
    let rafId = 0;
    const render = () => {
      const video = localVideoRef.current;
      const canvas = liveCanvasRef.current;
      if (video && canvas && video.readyState >= 2) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const targetW = mode === 'duo' ? 480 : 720;
          const targetH = mode === 'duo' ? 640 : 540;
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          const ts = performance.now();
          if (showSegmentedCanvas && segmenter) {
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

          if (showFacePropCanvas && faceLandmarker) {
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
    showLiveCanvas,
    showSegmentedCanvas,
    showFacePropCanvas,
    segmenter,
    faceLandmarker,
    faceProp,
    mirror,
    settings.splitScene,
    mode,
    mySeat,
  ]);

  const inviteUrl =
    typeof window !== 'undefined' && roomCode
      ? `${window.location.origin}/room/${roomCode}`
      : roomCode
        ? `/room/${roomCode}`
        : '';

  // Generate QR code lazily when popover opens
  useEffect(() => {
    if (!qrOpen || !inviteUrl) return;
    let cancelled = false;
    QRCode.toDataURL(inviteUrl, {
      margin: 1,
      width: 220,
      color: { dark: '#161311', light: '#FDFBF7' },
    })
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
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 bg-darkroom/95 p-5 text-center text-ivory">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-ivory/[0.06] ring-1 ring-ivory/[0.12]">
              <Camera size={22} weight="light" className="text-brass" />
            </div>
            <p className="max-w-xs text-sm font-medium text-ivory/90">
              {cameraError || 'Requesting studio camera access…'}
            </p>
            {cameraError && onRetryCamera && (
              <IslandButton
                variant="coral"
                size="sm"
                onClick={onRetryCamera}
                leadingIcon={<ArrowsClockwise size={14} weight="light" />}
              >
                Retry Camera
              </IslandButton>
            )}
          </div>
        )}

        {/* Seat badge — solid darkroom pill without scroll-repainting blur */}
        <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-darkroom/88 px-3 py-1 font-mono text-[10px] font-medium tracking-[0.06em] text-ivory ring-1 ring-ivory/[0.12]">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span className="max-w-[200px] truncate">{myBadgeText}</span>
          {mode === 'duo' && me?.ready && (
            <span className="ml-1 rounded-full bg-coral px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-ivory">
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
      <div className="relative h-full w-full overflow-hidden bg-[#181411]">
        {remoteStream ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="h-full w-full object-cover"
            style={{ filter: filterDef.cssFilter }}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-4 text-center text-ivory/85">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-ivory/[0.05] ring-1 ring-ivory/[0.12]">
              <Users size={20} weight="light" className="text-brass" />
            </div>
            <p className="font-display text-sm font-medium tracking-tight">
              {hasPartner
                ? `${partnerLabel} connecting video…`
                : 'Waiting for partner…'}
            </p>
            {roomCode && !hasPartner && (
              <p className="font-mono text-[11px] tracking-[0.24em] text-ivory/55">
                CODE {roomCode}
              </p>
            )}
          </div>
        )}

        <div className="pointer-events-none absolute right-3 bottom-3 flex items-center gap-1.5 rounded-full bg-darkroom/88 px-3 py-1 font-mono text-[10px] font-medium tracking-[0.06em] text-ivory ring-1 ring-ivory/[0.12]">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              hasPartner ? 'bg-emerald-400' : 'animate-pulse bg-amber-400'
            }`}
          />
          <span className="max-w-[200px] truncate">
            {hasPartner
              ? `${partnerLabel} (${partnerSeatLabel})`
              : `Open Seat (${partnerSeatLabel})`}
          </span>
          {partner?.ready && (
            <span className="ml-1 rounded-full bg-coral px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-ivory">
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
    <div className="mx-auto min-h-[100dvh] max-w-6xl px-4 pt-24 pb-16 sm:px-6">
      {/* ── STUDIO SUB-HEADER (SOLO) OR DUO ROOM COMMAND STRIP ──────────────── */}
      {mode === 'duo' && roomCode ? (
        <Reveal>
          <BezelCard
            variant="light"
            radius="xl"
            className="mb-6"
            innerClassName="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2.5 rounded-full bg-cream px-3.5 py-1.5 ring-1 ring-ink/[0.08]">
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
                className="inline-flex items-center gap-1.5 rounded-full bg-ivory px-3.5 py-2 text-xs font-medium text-ink ring-1 ring-ink/[0.09] transition-[transform,background-color,color] duration-300 ease-spring hover:bg-cream active:scale-[0.98]"
              >
                {copied ? (
                  <>
                    <Check
                      size={15}
                      weight="light"
                      className="text-emerald-600"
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

              {/* QR Invite Floating Popover (backdrop-blur-2xl strictly on floating overlay) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setQrOpen((prev) => !prev)}
                  aria-expanded={qrOpen}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium ring-1 transition-[transform,background-color,color] duration-300 ease-spring active:scale-[0.98] ${
                    qrOpen
                      ? 'bg-ink text-ivory ring-ink'
                      : 'bg-ivory text-ink ring-ink/[0.09] hover:bg-cream'
                  }`}
                >
                  <QrCode size={15} weight="light" />
                  <span>QR Invite</span>
                </button>

                {qrOpen && (
                  <div className="koma-shadow-ambient absolute left-0 z-30 mt-3 w-64 rounded-[1.75rem] bg-ivory/80 p-1.5 ring-1 ring-ink/[0.1] backdrop-blur-2xl">
                    <div className="rounded-[calc(1.75rem-0.375rem)] bg-ivory/95 p-4 ring-1 ring-ink/[0.05]">
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-semibold text-ink">
                          Scan to Join Duo
                        </span>
                        <button
                          type="button"
                          onClick={() => setQrOpen(false)}
                          aria-label="Close QR invite"
                          className="flex h-7 w-7 items-center justify-center rounded-full text-muted transition-colors duration-300 ease-spring hover:bg-cream hover:text-ink"
                        >
                          <X size={14} weight="light" />
                        </button>
                      </div>
                      <div className="mt-3 flex aspect-square items-center justify-center rounded-2xl bg-cream/75 p-2.5 ring-1 ring-ink/[0.07]">
                        {qrDataUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={qrDataUrl}
                            alt={`QR code for room ${roomCode}`}
                            className="h-full w-full rounded-xl object-contain"
                          />
                        ) : (
                          <CircleNotch
                            size={20}
                            weight="light"
                            className="animate-spin text-muted"
                          />
                        )}
                      </div>
                      <p className="mt-2.5 text-center font-mono text-[11px] tracking-[0.24em] text-muted">
                        {roomCode}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <a
                href={`/room/${roomCode}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-brass/[0.12] px-3.5 py-2 text-xs font-medium text-ink ring-1 ring-brass/30 transition-[transform,background-color] duration-300 ease-spring hover:bg-brass/20 active:scale-[0.98]"
              >
                <ArrowSquareOut
                  size={15}
                  weight="light"
                  className="text-brass"
                />
                <span>Test Duo in 2nd Tab</span>
              </a>
            </div>

            {/* Partner presence + Swap Seats + Mic */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-full bg-cream px-3.5 py-1.5 text-xs font-medium text-ink ring-1 ring-ink/[0.07]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    !connected
                      ? 'bg-coral'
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
                  <span className="rounded-full bg-coral px-2 py-0.5 font-mono text-[10px] font-semibold text-ivory">
                    Ready
                  </span>
                )}
              </div>

              {onSwapSeats && (
                <button
                  type="button"
                  onClick={onSwapSeats}
                  className="inline-flex items-center gap-1.5 rounded-full bg-ivory px-3.5 py-1.5 text-xs font-medium text-ink ring-1 ring-ink/[0.09] transition-[transform,background-color] duration-300 ease-spring hover:bg-cream active:scale-[0.98]"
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
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium ring-1 transition-[transform,background-color,color] duration-300 ease-spring active:scale-[0.98] ${
                    micEnabled
                      ? 'bg-ink text-ivory ring-ink'
                      : 'bg-ivory text-muted ring-ink/[0.09] hover:bg-cream hover:text-ink'
                  }`}
                >
                  {micEnabled ? (
                    <Microphone
                      size={15}
                      weight="light"
                      className="text-coral"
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
              <Eyebrow dot>Solo Studio · Viewfinder Check</Eyebrow>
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

      {/* ── MAIN LOBBY GRID: VIEWFINDER + SETTINGS ──────────────────────────── */}
      <div className="grid items-start gap-6 lg:grid-cols-[1.22fr_0.78fr]">
        {/* Left: Machined Viewfinder & Primary Shutter CTA */}
        <Reveal delayMs={60} className="space-y-4">
          <BezelCard
            variant="dark"
            radius="2xl"
            innerClassName="p-2.5 sm:p-3"
          >
            {/* Viewfinder Aperture */}
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[1.25rem] bg-darkroom ring-1 ring-ivory/[0.08]">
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
                    className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-ivory/25"
                  />
                </div>
              ) : (
                renderLocalPane()
              )}

              {/* Non-Captured Champagne-Brass SVG Pose Guide Overlay */}
              {poseGuideMarkup && (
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
                        stroke={
                          c.filled ? 'none' : 'rgba(198, 155, 82, 0.72)'
                        }
                        strokeWidth={1.1}
                        strokeDasharray={c.dashed ? '2.5 2' : undefined}
                        opacity={c.opacity ?? 0.85}
                      />
                    ))}
                  </svg>

                  <div className="absolute top-3.5 right-3.5 max-w-[52%] truncate rounded-full bg-darkroom/88 px-3 py-1 font-mono text-[10px] tracking-[0.12em] text-brass uppercase ring-1 ring-brass/35">
                    {poseGuideDef.name} · Guide
                  </div>
                </div>
              )}

              {/* Champagne brass viewfinder corner reticle ticks */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-3.5"
              >
                <span className="absolute top-0 left-0 h-4 w-4 border-t border-l border-brass/55" />
                <span className="absolute top-0 right-0 h-4 w-4 border-t border-r border-brass/55" />
                <span className="absolute bottom-0 left-0 h-4 w-4 border-b border-l border-brass/55" />
                <span className="absolute right-0 bottom-0 h-4 w-4 border-r border-b border-brass/55" />
              </div>

              {/* Top overlay pill showing active style & filter (no backdrop-blur) */}
              <div className="pointer-events-none absolute top-3.5 left-3.5 flex items-center gap-2 rounded-full bg-darkroom/88 px-3 py-1 font-mono text-[10px] tracking-[0.16em] text-ivory uppercase ring-1 ring-ivory/[0.12]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: styleDef.accent }}
                />
                <span>{styleDef.name}</span>
                <span className="text-ivory/40">·</span>
                <span className="text-ivory/80">{filterDef.name}</span>
              </div>
            </div>

            {/* Camera toolbar: Mirror + Device selector + AI status */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-ivory/80">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleMirror}
                  aria-pressed={mirror}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium ring-1 transition-[transform,background-color,color] duration-300 ease-spring active:scale-[0.98] ${
                    mirror
                      ? 'bg-ivory/[0.14] text-ivory ring-ivory/[0.18]'
                      : 'bg-ivory/[0.05] text-ivory/65 ring-ivory/[0.09] hover:bg-ivory/[0.1] hover:text-ivory'
                  }`}
                >
                  <FlipHorizontal size={15} weight="light" />
                  <span>{mirror ? 'Mirrored' : 'Normal'}</span>
                </button>

                {devices.length > 0 && (
                  <select
                    aria-label="Select camera"
                    value={selectedDeviceId || ''}
                    onChange={(e) => onSelectDevice(e.target.value)}
                    className="max-w-[210px] truncate rounded-full bg-ivory/[0.08] px-3.5 py-1.5 text-xs text-ivory ring-1 ring-ivory/[0.14] transition-colors duration-300 ease-spring focus:ring-brass focus:outline-none"
                  >
                    {devices.map((device, idx) => (
                      <option
                        key={device.deviceId}
                        value={device.deviceId}
                        className="bg-darkroom text-ivory"
                      >
                        {device.label || `Camera ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {faceProp !== 'none' && (
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-ivory/[0.05] px-3 py-1 font-mono text-[11px] ring-1 ring-ivory/[0.08]">
                    {faceLandmarkerStatus === 'loading' && (
                      <>
                        <CircleNotch
                          size={14}
                          weight="light"
                          className="animate-spin text-brass"
                        />
                        <span className="text-brass">Loading AR prop…</span>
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
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-ivory/[0.05] px-3 py-1 font-mono text-[11px] ring-1 ring-ivory/[0.08]">
                    {segmenterStatus === 'loading' && (
                      <>
                        <CircleNotch
                          size={14}
                          weight="light"
                          className="animate-spin text-brass"
                        />
                        <span className="text-brass">Loading AI cutout…</span>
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
                        AI cutout unavailable — using split-screen tint
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </BezelCard>

          {/* Primary Shutter Action Row — Tactile Button-in-Button IslandButton */}
          <div className="flex flex-wrap items-center gap-3">
            {mode === 'duo' ? (
              <IslandButton
                variant={me?.ready ? 'ink' : 'coral'}
                size="lg"
                disabled={!connected || (!me?.ready && !localStream)}
                onClick={() => onToggleReady?.(!me?.ready)}
                className={`flex-1 justify-between ${
                  me?.ready
                    ? '!bg-emerald-700 hover:!bg-emerald-800 !shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_18px_36px_-16px_rgba(4,120,87,0.42)]'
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
                {bothReady
                  ? 'Both Ready — Opening Curtain…'
                  : me?.ready
                    ? partner?.connected
                      ? `Ready! Waiting for ${partner.name}… (Click to cancel)`
                      : 'Ready! Share code to invite partner…'
                    : "I'm Ready"}
              </IslandButton>
            ) : (
              <>
                <IslandButton
                  variant="coral"
                  size="lg"
                  disabled={!localStream}
                  onClick={onStartSolo}
                  className="flex-1 justify-between"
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
                    leadingIcon={
                      <UploadSimple
                        size={17}
                        weight="light"
                        className="text-brass"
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

        {/* Right: Booth Settings Panel */}
        <Reveal delayMs={120}>
          <BezelCard
            as="aside"
            variant="light"
            radius="2xl"
            innerClassName="space-y-6 p-5 sm:p-6"
          >
            {/* Inline Name & City Identity Pill */}
            {onUpdateProfile && (
              <div className="border-b border-ink/[0.06] pb-5">
                <div className="flex items-center justify-between">
                  <h2 className="font-mono text-[10px] font-semibold tracking-[0.22em] text-muted uppercase">
                    Your Studio Tag
                  </h2>
                  <span className="font-mono text-[10px] text-muted">
                    {mode === 'duo' ? 'Live-synced' : 'Auto-titles strip'}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="koma-identity-name"
                      className="text-[11px] font-medium text-ink"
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
                      className="w-full rounded-xl bg-cream/75 px-3 py-2 text-xs font-medium text-ink ring-1 ring-ink/[0.09] transition-colors duration-300 ease-spring placeholder:text-muted/70 focus:bg-ivory focus:ring-coral/55 focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="koma-identity-city"
                      className="text-[11px] font-medium text-ink"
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
                      className="w-full rounded-xl bg-cream/75 px-3 py-2 text-xs font-medium text-ink ring-1 ring-ink/[0.09] transition-colors duration-300 ease-spring placeholder:text-muted/70 focus:bg-ivory focus:ring-coral/55 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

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
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-[transform,background-color,color,box-shadow] duration-300 ease-spring active:scale-[0.98] ${
                        active
                          ? 'bg-ink text-ivory shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                          : 'bg-cream/75 text-ink ring-1 ring-ink/[0.07] hover:bg-cream'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full ring-1 ring-white/50"
                        style={{ backgroundColor: style.accent }}
                      />
                      <span>{style.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Layout Picker */}
            <div className="border-t border-ink/[0.06] pt-5">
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
                      className={`flex flex-col items-center gap-1.5 rounded-2xl px-2 py-2.5 text-center transition-[transform,background-color,color,box-shadow] duration-300 ease-spring active:scale-[0.98] ${
                        active
                          ? 'bg-coral/[0.09] text-ink ring-1 ring-coral/55'
                          : 'bg-cream/60 text-muted ring-1 ring-ink/[0.06] hover:bg-cream hover:text-ink'
                      }`}
                    >
                      {/* Geometric layout diagram */}
                      <LayoutMiniIcon layout={opt.id} active={active} />
                      <span className="font-mono text-[11px] font-semibold whitespace-nowrap">
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* AR Face Props Selector */}
            {onSelectFaceProp && (
              <div className="border-t border-ink/[0.06] pt-5">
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
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-[transform,background-color,color,box-shadow] duration-300 ease-spring active:scale-[0.98] ${
                          active
                            ? 'bg-ink text-ivory shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                            : 'bg-cream/75 text-ink ring-1 ring-ink/[0.07] hover:bg-cream'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/50"
                          style={{ backgroundColor: prop.swatch }}
                        />
                        <span>{prop.name}</span>
                      </button>
                    );
                  })}
                </div>
                {faceProp !== 'none' && faceLandmarkerStatus === 'loading' && (
                  <p className="mt-2.5 flex items-center gap-1.5 font-mono text-[11px] text-muted">
                    <CircleNotch
                      size={13}
                      weight="light"
                      className="animate-spin text-brass"
                    />
                    <span>Loading lightweight face tracker…</span>
                  </p>
                )}
                {faceProp !== 'none' &&
                  faceLandmarkerStatus === 'unavailable' && (
                    <p className="mt-2.5 font-mono text-[11px] text-coral">
                      AR face props aren’t available in this browser.
                    </p>
                  )}
              </div>
            )}

            {/* Duo Pose-Alignment Guide Selector */}
            <div className="border-t border-ink/[0.06] pt-5">
              <div className="flex items-center justify-between">
                <h2 className="font-mono text-[10px] font-semibold tracking-[0.22em] text-muted uppercase">
                  {mode === 'duo' ? 'Duo Pose Guide' : 'Pose Alignment Guide'}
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
                      className={`inline-flex items-center rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-[transform,background-color,color,box-shadow] duration-300 ease-spring active:scale-[0.98] ${
                        active
                          ? 'bg-ink text-ivory shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                          : 'bg-cream/75 text-ink ring-1 ring-ink/[0.07] hover:bg-cream'
                      }`}
                    >
                      {guide.name}
                    </button>
                  );
                })}
              </div>
              {settings.poseGuide !== 'none' && (
                <p className="mt-2 text-[11px] text-muted">
                  {poseGuideDef.hint} — viewfinder only, never stamped on
                  photos.
                </p>
              )}
            </div>

            {/* Capture Mode & Countdown */}
            <div className="grid grid-cols-2 gap-3 border-t border-ink/[0.06] pt-5">
              <div>
                <h2 className="font-mono text-[10px] font-semibold tracking-[0.22em] text-muted uppercase">
                  Capture Mode
                </h2>
                <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-full bg-cream p-1 ring-1 ring-ink/[0.07]">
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
                        className={`rounded-full px-2 py-1.5 text-xs font-medium transition-[background-color,color] duration-300 ease-spring ${
                          active
                            ? 'bg-ink text-ivory'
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
                <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-full bg-cream p-1 ring-1 ring-ink/[0.07]">
                  {([3, 5] as const).map((sec) => {
                    const active = settings.countdownSec === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => onUpdateSettings({ countdownSec: sec })}
                        className={`rounded-full px-2 py-1.5 font-mono text-xs font-medium transition-[background-color,color] duration-300 ease-spring ${
                          active
                            ? 'bg-ink text-ivory'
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

            {/* Pose Prompts Toggle */}
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-cream/70 px-4 py-3 ring-1 ring-ink/[0.06]">
              <div>
                <p className="text-xs font-semibold text-ink">Pose Prompts</p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {mode === 'duo'
                    ? 'Synced pose ideas across both cameras'
                    : 'Playful pose cue before every shutter'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.posePrompts}
                onClick={() =>
                  onUpdateSettings({ posePrompts: !settings.posePrompts })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-300 ease-spring ${
                  settings.posePrompts ? 'bg-coral' : 'bg-ink/20'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 rounded-full bg-ivory transition-transform duration-300 ease-spring ${
                    settings.posePrompts ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Virtual Split-Scene Picker + AI Background Cutout */}
            <div className="border-t border-ink/[0.06] pt-5">
              <div className="flex items-center justify-between">
                <h2 className="font-mono text-[10px] font-semibold tracking-[0.22em] text-muted uppercase">
                  Virtual Split-Scene
                </h2>
                <span className="text-[11px] font-medium text-ink">
                  {sceneDef.name}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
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
                      className={`flex items-center gap-2.5 rounded-2xl px-3 py-2 text-left text-xs font-medium transition-[transform,background-color,color,box-shadow] duration-300 ease-spring active:scale-[0.98] ${
                        active
                          ? 'bg-coral/[0.09] text-ink ring-1 ring-coral/55'
                          : 'bg-cream/60 text-muted ring-1 ring-ink/[0.06] hover:bg-cream hover:text-ink'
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
              <div className="mt-3 rounded-2xl bg-cream/70 px-4 py-3 ring-1 ring-ink/[0.06]">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                      <Sparkle
                        size={14}
                        weight="light"
                        className="text-brass"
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
                    aria-checked={settings.useAiBg}
                    disabled={settings.splitScene === 'none'}
                    onClick={() =>
                      onUpdateSettings({ useAiBg: !settings.useAiBg })
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-300 ease-spring disabled:cursor-not-allowed disabled:opacity-40 ${
                      settings.useAiBg ? 'bg-coral' : 'bg-ink/20'
                    }`}
                  >
                    <span
                      className={`inline-block h-4.5 w-4.5 rounded-full bg-ivory transition-transform duration-300 ease-spring ${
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
                      className="animate-spin text-brass"
                    />
                    <span>Downloading lightweight MediaPipe selfie model…</span>
                  </p>
                )}

                {settings.useAiBg && segmenterStatus === 'unavailable' && (
                  <p className="mt-2.5 font-mono text-[11px] text-coral">
                    AI cutout isn’t available in this browser — falling back
                    smoothly to split-screen tint.
                  </p>
                )}
              </div>
            </div>
          </BezelCard>
        </Reveal>
      </div>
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
  const cell = active ? 'bg-coral/85' : 'bg-ink/22';
  const frame = active ? 'ring-coral/40' : 'ring-ink/18';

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
