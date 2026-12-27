'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import QRCode from 'qrcode';
import {
  ArrowUpRight,
  Camera,
  Check,
  Copy,
  DownloadSimple,
  Image as ImageIcon,
  Sparkle,
} from '@phosphor-icons/react';
import { playPhotoDrop } from '@/lib/sound';
import {
  BezelCard,
  Eyebrow,
  IslandButton,
  IslandLink,
  Reveal,
} from '@/components/ui/StudioPrimitives';

interface ShareMetadata {
  id: string;
  title: string;
  layout: string;
  dateText: string;
  mode: string;
  createdAt: number;
  hasGif: boolean;
  imageUrl: string;
  gifUrl?: string | null;
}

export default function SharePage() {
  const params = useParams<{ id: string }>();
  const shareId = params?.id ?? '';

  const [share, setShare] = useState<ShareMetadata | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'not-found'>(
    'loading'
  );
  const [viewFormat, setViewFormat] = useState<'png' | 'gif'>('png');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    if (!shareId) {
      setStatus('not-found');
      return;
    }

    let active = true;
    setStatus('loading');

    fetch(`/api/shares/${encodeURIComponent(shareId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Not found');
        return (await res.json()) as ShareMetadata;
      })
      .then((data) => {
        if (!active) return;
        setShare(data);
        setViewFormat(data.hasGif && data.gifUrl ? 'gif' : 'png');
        setStatus('ready');
      })
      .catch(() => {
        if (!active) return;
        setShare(null);
        setStatus('not-found');
      });

    return () => {
      active = false;
    };
  }, [shareId]);

  useEffect(() => {
    if (status !== 'ready' || typeof window === 'undefined') return;
    let active = true;
    QRCode.toDataURL(window.location.href, {
      width: 220,
      margin: 2,
      color: { dark: '#111113', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // Ignore QR generation issues
      });
    return () => {
      active = false;
    };
  }, [status]);

  const handleCopyLink = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownloadAsset = async (url: string, filename: string) => {
    setDownloadError(null);
    try {
      const res = await fetch(url);
      if (res.status === 404) {
        setShare(null);
        setStatus('not-found');
        return;
      }
      if (!res.ok) {
        setDownloadError('Could not download this file. Please try again.');
        return;
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
      playPhotoDrop();
    } catch {
      setDownloadError('Download failed. Check your connection and try again.');
    }
  };

  if (status === 'loading') {
    return (
      <div className="mx-auto flex min-h-[75dvh] max-w-5xl flex-col items-center justify-center px-4 pt-28 pb-24">
        <BezelCard
          variant="cream"
          radius="2xl"
          innerClassName="h-[460px] w-64 animate-pulse"
        >
          <span className="sr-only">Loading shared strip</span>
        </BezelCard>
        <div className="mt-6">
          <Eyebrow>Developing Shared Strip</Eyebrow>
        </div>
      </div>
    );
  }

  if (status === 'not-found' || !share) {
    return (
      <div className="mx-auto flex min-h-[75dvh] max-w-xl flex-col items-center justify-center px-4 pt-28 pb-24 text-center">
        <Reveal className="w-full">
          <BezelCard
            variant="cream"
            radius="2xl"
            innerClassName="flex flex-col items-center px-6 py-16 sm:px-10"
          >
            <Eyebrow>404 · Film Missing</Eyebrow>
            <h1 className="mt-5 font-display text-3xl font-semibold tracking-[-0.02em] text-ink sm:text-4xl">
              This photo strip could not be found
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
              The link may have expired or been mistyped. Step into the booth to shoot a fresh strip in seconds.
            </p>
            <div className="mt-8">
              <IslandLink
                href="/?home=1"
                variant="coral"
                size="lg"
                leadingIcon={<Camera weight="light" className="h-4 w-4" />}
                icon={<ArrowUpRight weight="light" className="h-4 w-4" />}
              >
                Open Your Own Koma Booth
              </IslandLink>
            </div>
          </BezelCard>
        </Reveal>
      </div>
    );
  }

  const activeImageUrl =
    viewFormat === 'gif' && share.hasGif && share.gifUrl
      ? share.gifUrl
      : share.imageUrl;

  const formattedMode =
    share.mode === 'duo'
      ? 'Duo Session'
      : share.mode === 'upload'
        ? 'Upload Craft'
        : 'Solo Session';

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-28 pb-24 sm:px-6">
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_368px]">
        {/* Exhibition Print Stage */}
        <Reveal>
          <BezelCard
            as="section"
            variant="cream"
            radius="2xl"
            innerClassName="flex flex-col items-center px-5 py-9 sm:px-10 sm:py-12"
          >
            {share.hasGif && share.gifUrl && (
              <div className="mb-7 inline-flex rounded-full border border-line bg-surface p-1 koma-shadow-ambient">
                <button
                  type="button"
                  onClick={() => setViewFormat('png')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-500 ease-spring active:scale-[0.97] ${
                    viewFormat === 'png'
                      ? 'bg-ink text-canvas'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <ImageIcon weight="light" className="h-3.5 w-3.5" />
                  <span>Static PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewFormat('gif')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-500 ease-spring active:scale-[0.97] ${
                    viewFormat === 'gif'
                      ? 'bg-accent text-[#FAFAFA]'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <Sparkle weight="light" className="h-3.5 w-3.5" />
                  <span>Live GIF</span>
                </button>
              </div>
            )}

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeImageUrl}
              alt={share.title || 'Koma shared photo strip'}
              className="max-h-[74dvh] w-auto max-w-full rounded-md border border-line shadow-[0_28px_72px_-24px_rgba(0,0,0,0.24),0_10px_24px_-12px_rgba(0,0,0,0.10)] dark:shadow-[0_28px_72px_-20px_rgba(0,0,0,0.68)]"
            />
          </BezelCard>
        </Reveal>

        {/* Share Details, Downloads & QR */}
        <aside className="flex flex-col gap-6">
          <Reveal delayMs={100}>
            <BezelCard
              variant="light"
              radius="2xl"
              innerClassName="p-6"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Eyebrow tone="light">
                  {formattedMode}
                </Eyebrow>
                {share.layout && (
                  <span className="rounded-full border border-line bg-subtle px-2.5 py-1 font-mono text-[10px] tracking-[0.16em] text-muted uppercase">
                    {share.layout.replace('-', ' ')}
                  </span>
                )}
                {share.hasGif && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-accent/25 bg-accent/10 px-2.5 py-1 font-mono text-[10px] font-medium tracking-[0.16em] text-accent-fg uppercase">
                    <Sparkle weight="light" className="h-2.5 w-2.5" />
                    <span>LIVE</span>
                  </span>
                )}
              </div>

              <h1 className="mt-4 font-display text-2xl font-semibold tracking-[-0.02em] text-ink sm:text-3xl">
                {share.title || 'KOMA STUDIO'}
              </h1>
              {share.dateText && (
                <p className="mt-1.5 font-mono text-xs text-muted">
                  {share.dateText}
                </p>
              )}

              <div className="mt-6 flex flex-col gap-2.5">
                {downloadError && (
                  <p className="rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-xs text-accent-fg">
                    {downloadError}
                  </p>
                )}
                <IslandButton
                  variant="ink"
                  size="md"
                  className="w-full justify-between"
                  leadingIcon={
                    <DownloadSimple weight="light" className="h-4 w-4" />
                  }
                  icon={<ArrowUpRight weight="light" className="h-3.5 w-3.5" />}
                  onClick={() =>
                    handleDownloadAsset(share.imageUrl, `koma-${share.id}.png`)
                  }
                >
                  Download HD PNG
                </IslandButton>

                {share.hasGif && share.gifUrl && (
                  <IslandButton
                    variant="coral"
                    size="md"
                    className="w-full justify-between"
                    leadingIcon={<Sparkle weight="light" className="h-4 w-4" />}
                    icon={
                      <ArrowUpRight weight="light" className="h-3.5 w-3.5" />
                    }
                    onClick={() =>
                      handleDownloadAsset(
                        share.gifUrl as string,
                        `koma-${share.id}-live.gif`
                      )
                    }
                  >
                    Download Live GIF
                  </IslandButton>
                )}

                <IslandButton
                  variant="light"
                  size="md"
                  className="w-full justify-between"
                  leadingIcon={
                    copied ? (
                      <Check weight="light" className="h-4 w-4 text-accent-fg" />
                    ) : (
                      <Copy weight="light" className="h-4 w-4" />
                    )
                  }
                  onClick={handleCopyLink}
                >
                  {copied ? 'Link Copied' : 'Copy Share Link'}
                </IslandButton>
              </div>
            </BezelCard>
          </Reveal>

          {/* Architectural QR Handoff Card */}
          {qrDataUrl && (
            <Reveal delayMs={180}>
              <BezelCard
                variant="cream"
                radius="2xl"
                innerClassName="flex items-center gap-4 p-4 sm:p-5"
              >
                <div className="shrink-0 rounded-xl border border-black/10 bg-white p-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrDataUrl}
                    alt="QR code for this Koma photo strip"
                    className="h-24 w-24 rounded-lg"
                  />
                </div>
                <div>
                  <div className="font-mono text-[10px] font-medium tracking-[0.22em] text-accent-fg uppercase">
                    Phone Handoff
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">
                    Scan with any phone camera to open and save this archival strip directly.
                  </p>
                </div>
              </BezelCard>
            </Reveal>
          )}

          {/* Darkroom CTA Card */}
          <Reveal delayMs={250}>
            <BezelCard
              variant="dark"
              radius="2xl"
              innerClassName="p-6"
            >
              <Eyebrow tone="dark">Made with Koma</Eyebrow>
              <h2 className="mt-3.5 font-display text-xl font-semibold tracking-[-0.02em] text-[#F5F5F7]">
                Shoot your own strip
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#F5F5F7]/75">
                Instant solo strips or synchronized split-screen Duo rooms from anywhere.
              </p>
              <IslandLink
                href="/?home=1"
                variant="coral"
                size="md"
                className="mt-5 w-full justify-between"
                leadingIcon={<Camera weight="light" className="h-4 w-4" />}
                icon={<ArrowUpRight weight="light" className="h-4 w-4" />}
              >
                Open Your Own Koma Booth
              </IslandLink>
            </BezelCard>
          </Reveal>
        </aside>
      </div>
    </div>
  );
}
