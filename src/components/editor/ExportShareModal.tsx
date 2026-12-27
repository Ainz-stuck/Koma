'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowSquareOut,
  ArrowUpRight,
  Check,
  CircleNotch,
  Copy,
  DeviceMobile,
  DownloadSimple,
  FilmStrip,
  Image as ImageIcon,
  LinkSimple,
  Printer,
  ShareNetwork,
  Sparkle,
  VideoCamera,
  X,
} from '@phosphor-icons/react';
import type {
  BoothStyleId,
  CapturedShot,
  EditorState,
} from '@/types/booth';
import {
  blobToDataUrl,
  downloadBlob,
  exportLiveStripGif,
  exportLiveStripWebm,
  exportLockscreenPng,
  exportPrintSheet4x6,
  exportStripPng,
  hasAnyLiveFrames,
  renderStripToCanvas,
} from '@/lib/stripRenderer';
import { saveStripSnapshot } from '@/lib/galleryDb';
import { playPhotoDrop } from '@/lib/sound';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import {
  BezelCard,
  Eyebrow,
  IslandButton,
} from '@/components/ui/StudioPrimitives';

export interface ExportShareModalProps {
  open: boolean;
  onClose: () => void;
  editor: EditorState;
  shots: CapturedShot[];
  selectedIndices: number[];
  mode: 'solo' | 'duo' | 'upload';
  boothStyle: BoothStyleId;
  recordId?: string | null;
  onSavedRecordId?: (id: string) => void;
}

type ExportKind = 'png' | 'lockscreen' | 'print4x6' | 'gif' | 'webm';

interface ShareResult {
  id: string;
  url: string;
  fullUrl: string;
  hasGif: boolean;
  qrDataUrl: string;
}

function slugifyTitle(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return cleaned || 'koma-strip';
}

export function ExportShareModal({
  open,
  onClose,
  editor,
  shots,
  selectedIndices,
  mode,
  boothStyle,
  recordId,
  onSavedRecordId,
}: ExportShareModalProps) {
  const [busyKind, setBusyKind] = useState<ExportKind | null>(null);
  const [doneKinds, setDoneKinds] = useState<Partial<Record<ExportKind, boolean>>>(
    {}
  );
  const [exportError, setExportError] = useState<string | null>(null);

  const [savedToRoll, setSavedToRoll] = useState(false);
  const recordIdRef = useRef<string | null>(recordId ?? null);
  useEffect(() => {
    recordIdRef.current = recordId ?? null;
  }, [recordId]);
  const onSavedRecordIdRef = useRef(onSavedRecordId);
  onSavedRecordIdRef.current = onSavedRecordId;

  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [shareResult, setShareResult] = useState<ShareResult | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const modalRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useFocusTrap(modalRef, open, {
    onEscape: onClose,
    initialFocusRef: closeBtnRef,
  });

  const hasLiveClips = useMemo(
    () => hasAnyLiveFrames(editor, shots, selectedIndices),
    [editor, shots, selectedIndices]
  );

  // Reset transient feedback when closed and lock background scroll while open
  useEffect(() => {
    if (!open) {
      setExportError(null);
      setShareError(null);
      setCopiedLink(false);
      setDoneKinds({});
      setStatusMessage('');
      return;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const snapshotInputRef = useRef({
    mode,
    boothStyle,
    shots,
    selectedIndices,
    editor,
  });
  snapshotInputRef.current = {
    mode,
    boothStyle,
    shots,
    selectedIndices,
    editor,
  };

  // Auto-save current strip into IndexedDB Film Roll once per modal open (never wipe shareResult on Duo partner edits)
  useEffect(() => {
    if (!open) return;
    const snap = snapshotInputRef.current;
    if (snap.shots.length === 0) return;

    let cancelled = false;
    setSavedToRoll(false);
    setShareResult(null);

    const persistStrip = async () => {
      try {
        const id = await saveStripSnapshot({
          id: recordIdRef.current,
          mode: snap.mode,
          boothStyle: snap.boothStyle,
          shots: snap.shots,
          selectedIndices: snap.selectedIndices,
          editor: snap.editor,
        });
        recordIdRef.current = id;
        onSavedRecordIdRef.current?.(id);
        if (!cancelled) {
          setSavedToRoll(true);
        }
      } catch {
        // Film Roll auto-save is best-effort (e.g. private browsing quota)
      }
    };

    void persistStrip();
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const fileSlug = slugifyTitle(editor.title);

  const handleExport = async (kind: ExportKind) => {
    if (busyKind) return;
    setBusyKind(kind);
    setExportError(null);

    try {
      let blob: Blob | null = null;
      let filename = `${fileSlug}.png`;

      switch (kind) {
        case 'png':
          blob = await exportStripPng(editor, shots, selectedIndices);
          filename = `${fileSlug}-strip.png`;
          break;
        case 'lockscreen':
          blob = await exportLockscreenPng(editor, shots, selectedIndices);
          filename = `${fileSlug}-lockscreen.png`;
          break;
        case 'print4x6':
          blob = await exportPrintSheet4x6(editor, shots, selectedIndices);
          filename = `${fileSlug}-print-4x6.png`;
          break;
        case 'gif':
          blob = await exportLiveStripGif(editor, shots, selectedIndices);
          filename = `${fileSlug}-live.gif`;
          break;
        case 'webm':
          blob = await exportLiveStripWebm(editor, shots, selectedIndices);
          filename = `${fileSlug}-live.webm`;
          break;
      }

      if (!blob) {
        setExportError(
          kind === 'webm'
            ? 'Live WebM recording is not supported in this browser or no motion clips were captured.'
            : 'No live motion clips available for this strip.'
        );
        return;
      }

      if (!mountedRef.current) return;
      downloadBlob(blob, filename);
      playPhotoDrop();
      setDoneKinds((prev) => ({ ...prev, [kind]: true }));
      setStatusMessage(`Downloaded ${filename}.`);
    } catch (err) {
      if (!mountedRef.current) return;
      setExportError(
        err instanceof Error ? err.message : 'Export failed. Please try again.'
      );
    } finally {
      if (mountedRef.current) setBusyKind(null);
    }
  };

  const handleCreateShareLink = async () => {
    if (sharing) return;
    setSharing(true);
    setShareError(null);

    try {
      let pngBlob = await exportStripPng(editor, shots, selectedIndices);
      // Stay safely beneath the 10 MB share payload cap on high-noise 2x2 grids
      if (pngBlob.size > 9_200_000) {
        const scaledCanvas = document.createElement('canvas');
        await renderStripToCanvas(scaledCanvas, editor, shots, {
          scale: 0.72,
          selectedIndices,
        });
        pngBlob = await new Promise<Blob>((resolve, reject) => {
          scaledCanvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG.'))),
            'image/png'
          );
        });
      }
      const pngDataUrl = await blobToDataUrl(pngBlob);

      let gifDataUrl: string | undefined;
      if (hasLiveClips) {
        const gifBlob = await exportLiveStripGif(editor, shots, selectedIndices);
        // Keep combined payload comfortably under the 10 MB API cap
        if (gifBlob && pngBlob.size + gifBlob.size < 9_200_000) {
          gifDataUrl = await blobToDataUrl(gifBlob);
        }
      }

      const res = await fetch('/api/shares', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pngDataUrl,
          gifDataUrl,
          title: editor.title,
          layout: editor.layout,
          dateText: editor.showDate ? editor.dateText : '',
          mode,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        id?: string;
        url?: string;
        hasGif?: boolean;
        error?: string;
      };

      if (!res.ok || !data.id) {
        throw new Error(data.error || 'Could not create share link.');
      }

      const relUrl = data.url || `/share/${data.id}`;
      const fullUrl = relUrl.startsWith('http')
        ? relUrl
        : `${window.location.origin}${relUrl}`;

      const QRCode = (await import('qrcode')).default;
      const qrDataUrl = await QRCode.toDataURL(fullUrl, {
        width: 220,
        margin: 2,
        color: { dark: '#111113', light: '#FFFFFF' },
      });

      if (!mountedRef.current) return;
      setShareResult({
        id: data.id,
        url: relUrl,
        fullUrl,
        hasGif: Boolean(data.hasGif),
        qrDataUrl,
      });
      setStatusMessage('Share link and QR code are ready.');
      playPhotoDrop();
    } catch (err) {
      if (!mountedRef.current) return;
      setShareError(
        err instanceof Error ? err.message : 'Unable to generate share link.'
      );
    } finally {
      if (mountedRef.current) setSharing(false);
    }
  };

  const handleCopyLink = async () => {
    if (!shareResult) return;
    try {
      await navigator.clipboard.writeText(shareResult.fullUrl);
      setCopiedLink(true);
      setStatusMessage('Share link copied to clipboard.');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback for restricted clipboard contexts
      setShareError('Copy manually from the link box below.');
    }
  };

  const exportCards: Array<{
    kind: ExportKind;
    title: string;
    subtitle: string;
    badge: string;
    icon: typeof ImageIcon;
    disabled?: boolean;
    disabledReason?: string;
  }> = [
    {
      kind: 'png',
      title: 'HD PNG Strip',
      subtitle: 'Full-resolution archival digital strip',
      badge: 'PNG',
      icon: ImageIcon,
    },
    {
      kind: 'lockscreen',
      title: 'Phone Lockscreen',
      subtitle: '1170×2532 with clock safe-zone framing',
      badge: '9:19.5',
      icon: DeviceMobile,
    },
    {
      kind: 'print4x6',
      title: '4×6" Printable Dual-Strip',
      subtitle: '300 DPI dual-strip sheet with trim marks',
      badge: '300 DPI',
      icon: Printer,
    },
    {
      kind: 'gif',
      title: 'Animated Live GIF',
      subtitle: 'Looping motion photo strip for socials',
      badge: 'LIVE',
      icon: Sparkle,
      disabled: !hasLiveClips,
      disabledReason: 'Requires live booth motion capture',
    },
    {
      kind: 'webm',
      title: 'Live Strip Video (WebM)',
      subtitle: 'Smooth video loop for reels & stories',
      badge: 'WEBM',
      icon: VideoCamera,
      disabled: !hasLiveClips,
      disabledReason: 'Requires live booth motion capture',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-darkroom/75 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={onClose}
    >
      {/* Crisp Architectural Modal Enclosure */}
      <div
        ref={modalRef}
        tabIndex={-1}
        className="relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-[0_36px_90px_-24px_rgba(0,0,0,0.55)] focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {statusMessage}
        </div>
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-line bg-subtle px-5 py-4 sm:px-6 sm:py-5">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                id="export-modal-title"
                className="font-display text-xl font-semibold tracking-[-0.02em] text-ink sm:text-2xl"
              >
                Export &amp; Share Strip
              </h2>
              {savedToRoll && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 py-0.5 font-mono text-[10px] font-medium tracking-[0.18em] text-ink uppercase">
                  <FilmStrip weight="light" className="h-3 w-3 text-accent-fg" />
                  <span>Saved to Film Roll</span>
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-muted sm:text-sm">
              Download archival studio prints or mint an instant QR showcase link.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface text-ink transition-[background-color,color,border-color,transform] duration-500 ease-spring hover:border-ink hover:bg-ink hover:text-canvas active:scale-95"
          >
            <X weight="light" className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-6 overflow-y-auto px-4 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-6">
          {/* Export Formats */}
          <section>
            <h3 className="mb-3 font-mono text-[10px] font-medium tracking-[0.22em] text-muted uppercase">
              Download Formats
            </h3>

            {exportError && (
              <div
                role="alert"
                className="mb-3 rounded-xl border border-accent/30 bg-accent/10 px-4 py-2.5 text-xs font-medium text-accent-fg"
              >
                {exportError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {exportCards.map((card) => {
                const Icon = card.icon;
                const isBusy = busyKind === card.kind;
                const isDone = Boolean(doneKinds[card.kind]);
                const isDisabled =
                  Boolean(card.disabled) || (busyKind !== null && !isBusy);

                return (
                  <button
                    key={card.kind}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handleExport(card.kind)}
                    className={`group flex h-full items-start gap-3 rounded-2xl border p-3.5 text-left transition-[transform,background-color,border-color,opacity] duration-500 ease-spring active:scale-[0.985] ${
                      card.disabled
                        ? 'cursor-not-allowed border-line bg-subtle/60 opacity-55'
                        : isDone
                          ? 'border-accent/40 bg-accent/10'
                          : 'border-line bg-surface hover:-translate-y-0.5 hover:border-line-strong hover:bg-subtle/70'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-[background-color,color,border-color] duration-500 ease-spring ${
                        card.disabled
                          ? 'border-line bg-subtle text-muted'
                          : 'border-line bg-subtle text-ink group-hover:border-ink group-hover:bg-ink group-hover:text-canvas'
                      }`}
                    >
                      {isBusy ? (
                        <CircleNotch
                          weight="light"
                          className="h-4 w-4 animate-spin"
                        />
                      ) : isDone ? (
                        <Check
                          weight="light"
                          className="h-4 w-4 text-accent-fg group-hover:text-canvas"
                        />
                      ) : (
                        <Icon weight="light" className="h-4 w-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-ink">
                          {card.title}
                        </span>
                        <span className="shrink-0 rounded-full border border-line bg-subtle px-2 py-0.5 font-mono text-[10px] font-medium text-muted">
                          {card.badge}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs leading-snug text-muted">
                        {card.disabled ? card.disabledReason : card.subtitle}
                      </p>
                      {!card.disabled && (
                        <span className="mt-2.5 inline-flex items-center gap-1 font-mono text-[11px] font-medium text-accent-fg">
                          <DownloadSimple
                            weight="light"
                            className="h-3.5 w-3.5"
                          />
                          <span>
                            {isBusy
                              ? 'Rendering…'
                              : isDone
                                ? 'Downloaded'
                                : 'Download'}
                          </span>
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Shareable Link & QR Code */}
          <BezelCard
            as="section"
            variant="cream"
            radius="xl"
            innerClassName="p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="flex items-center gap-2 font-display text-base font-semibold text-ink">
                  <ShareNetwork
                    weight="light"
                    className="h-4 w-4 text-accent-fg"
                  />
                  <span>Shareable Strip Link &amp; QR Code</span>
                </h3>
                <p className="mt-0.5 text-xs text-muted">
                  Host your strip on an exhibition showcase page with instant phone QR scan.
                </p>
              </div>

              {!shareResult && (
                <IslandButton
                  variant="coral"
                  size="sm"
                  disabled={sharing}
                  onClick={handleCreateShareLink}
                  leadingIcon={
                    sharing ? (
                      <CircleNotch
                        weight="light"
                        className="h-3.5 w-3.5 animate-spin"
                      />
                    ) : (
                      <LinkSimple weight="light" className="h-3.5 w-3.5" />
                    )
                  }
                  icon={<ArrowUpRight weight="light" className="h-3.5 w-3.5" />}
                >
                  {sharing ? 'Generating…' : 'Create Share Link'}
                </IslandButton>
              )}
            </div>

            {shareError && (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-accent/30 bg-accent/10 px-3.5 py-2 text-xs font-medium text-accent-fg"
              >
                {shareError}
              </div>
            )}

            {shareResult && (
              <BezelCard
                variant="light"
                radius="xl"
                className="mt-4"
                innerClassName="flex flex-col items-center gap-4 p-4 sm:flex-row sm:items-stretch"
              >
                {/* Architectural QR Card Tray */}
                <div className="flex shrink-0 flex-col items-center justify-center rounded-2xl border border-line bg-subtle p-3">
                  <div className="rounded-xl border border-black/10 bg-white p-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={shareResult.qrDataUrl}
                      alt="QR code to open shared Koma strip"
                      className="h-32 w-32 rounded-lg"
                    />
                  </div>
                  <span className="mt-2 font-mono text-[10px] tracking-[0.2em] text-muted uppercase">
                    Scan to Save
                  </span>
                </div>

                <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Eyebrow tone="light">Live Showcase Ready</Eyebrow>
                      {shareResult.hasGif && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-accent/25 bg-accent/10 px-2.5 py-0.5 font-mono text-[10px] font-medium text-accent-fg">
                          <Sparkle weight="light" className="h-2.5 w-2.5" />
                          <span>LIVE GIF</span>
                        </span>
                      )}
                    </div>
                    <div className="mt-3 flex flex-col gap-2 min-[380px]:flex-row min-[380px]:items-center">
                      <input
                        type="text"
                        readOnly
                        value={shareResult.fullUrl}
                        aria-label="Shareable strip URL"
                        onFocus={(e) => e.currentTarget.select()}
                        className="w-full min-w-0 rounded-xl border border-line-strong bg-subtle px-3.5 py-2 font-mono text-xs text-ink focus:border-ink focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-ink px-3.5 py-2 text-xs font-medium text-canvas transition-[background-color,transform] duration-500 ease-spring hover:bg-ink/90 active:scale-[0.97]"
                      >
                        {copiedLink ? (
                          <>
                            <Check
                              weight="light"
                              className="h-3.5 w-3.5"
                            />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy weight="light" className="h-3.5 w-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      href={`/share/${shareResult.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-subtle px-4 py-2 text-xs font-medium text-ink transition-[background-color,color,border-color,transform] duration-500 ease-spring hover:border-ink hover:bg-ink hover:text-canvas active:scale-[0.98]"
                    >
                      <ArrowSquareOut weight="light" className="h-3.5 w-3.5" />
                      <span>Open Share Page</span>
                    </Link>
                    <button
                      type="button"
                      disabled={sharing}
                      onClick={handleCreateShareLink}
                      className="text-xs font-medium text-muted underline-offset-4 transition-colors duration-300 ease-spring hover:text-ink hover:underline disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {sharing ? 'Regenerating…' : 'Regenerate'}
                    </button>
                  </div>
                </div>
              </BezelCard>
            )}
          </BezelCard>
        </div>
      </div>
    </div>
  );
}
