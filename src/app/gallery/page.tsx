'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Camera,
  CircleNotch,
  DownloadSimple,
  FilmStrip,
  PencilSimple,
  Sparkle,
  Trash,
  Users,
} from '@phosphor-icons/react';
import type { SavedStripRecord } from '@/types/booth';
import { deleteStrip, listStrips } from '@/lib/galleryDb';
import { playPhotoDrop } from '@/lib/sound';
import {
  BezelCard,
  Eyebrow,
  IslandLink,
  Reveal,
} from '@/components/ui/StudioPrimitives';

function formatRecordDate(record: SavedStripRecord): string {
  if (record.editor.dateText) return record.editor.dateText;
  const d = new Date(record.createdAt);
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function modeLabel(mode: SavedStripRecord['mode']): string {
  if (mode === 'duo') return 'Duo';
  if (mode === 'upload') return 'Upload';
  return 'Solo';
}

export default function GalleryPage() {
  const [strips, setStrips] = useState<SavedStripRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');

  useEffect(() => {
    let active = true;
    listStrips()
      .then((records) => {
        if (active) setStrips(records);
      })
      .catch(() => {
        if (active) setStrips([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleDownload = async (record: SavedStripRecord) => {
    if (downloadingId) return;
    setDownloadingId(record.id);
    setStatusMessage(`Exporting ${record.editor.title || 'photo strip'} as PNG.`);
    try {
      const { downloadBlob, exportStripPng } = await import(
        '@/lib/stripRenderer'
      );
      const blob = await exportStripPng(
        record.editor,
        record.shots,
        record.selectedIndices
      );
      const slug =
        record.editor.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 32) || 'koma-strip';
      downloadBlob(blob, `${slug}.png`);
      playPhotoDrop();
      setStatusMessage(`Downloaded ${record.editor.title || 'photo strip'}.`);
    } catch {
      // Fallback to saved thumbnail if full shot assets cannot be decoded
      if (record.thumbnailDataUrl) {
        const a = document.createElement('a');
        a.href = record.thumbnailDataUrl;
        a.download = `koma-${record.id}.jpg`;
        a.click();
        setStatusMessage(`Downloaded preview for ${record.editor.title || 'photo strip'}.`);
      }
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    const target = strips.find((item) => item.id === id);
    setDeleteError(null);
    try {
      await deleteStrip(id);
      setStrips((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteId(null);
      setStatusMessage(
        `Deleted ${target?.editor.title || 'photo strip'} from Film Roll.`
      );
    } catch {
      const msg = 'Could not delete strip from browser storage. Please try again.';
      setDeleteError(msg);
      setStatusMessage(msg);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-[calc(6rem+env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-[calc(7rem+env(safe-area-inset-top))] sm:pb-24">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {statusMessage}
      </div>
      {/* Editorial Archive Header */}
      <Reveal>
        <header className="flex flex-col justify-between gap-6 border-b border-line pb-10 md:flex-row md:items-end">
          <div>
            <Eyebrow>Local Darkroom Archive</Eyebrow>
            <h1 className="mt-4 font-display text-4xl leading-[1.05] font-semibold tracking-[-0.03em] text-ink sm:text-5xl lg:text-[3.5rem]">
              Film Roll
            </h1>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted sm:text-base">
              {loading
                ? 'Developing your saved strips from local storage…'
                : strips.length === 0
                  ? 'Every solo & duo photo strip you save stays archived right here on this device.'
                  : `${strips.length} archival ${strips.length === 1 ? 'strip' : 'strips'} developed and stored locally in your browser.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <IslandLink
              href="/solo"
              variant="light"
              size="md"
              leadingIcon={<Camera weight="light" className="h-4 w-4" />}
              icon={<ArrowUpRight weight="light" className="h-3.5 w-3.5" />}
            >
              Solo Booth
            </IslandLink>
            <IslandLink
              href="/room/new"
              variant="coral"
              size="md"
              leadingIcon={<Users weight="light" className="h-4 w-4" />}
              icon={<ArrowUpRight weight="light" className="h-3.5 w-3.5" />}
            >
              Start Duo Room
            </IslandLink>
          </div>
        </header>
      </Reveal>

      {deleteError && (
        <p className="mt-4 font-mono text-xs text-accent-fg" role="alert">
          {deleteError}
        </p>
      )}

      {/* Content */}
      {loading ? (
        <div className="mt-12 grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <BezelCard
              key={idx}
              variant="cream"
              radius="2xl"
              innerClassName="h-[26rem] animate-pulse"
            >
              <span className="sr-only">Loading strip</span>
            </BezelCard>
          ))}
        </div>
      ) : strips.length === 0 ? (
        <Reveal delayMs={80} className="mt-12">
          <BezelCard
            variant="cream"
            radius="2xl"
            innerClassName="flex flex-col items-center justify-center px-6 py-20 text-center sm:py-24"
          >
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-line bg-surface">
              <FilmStrip weight="light" className="h-7 w-7 text-accent-fg" />
            </div>
            <h2 className="mt-6 font-display text-2xl font-semibold tracking-[-0.02em] text-ink sm:text-3xl">
              Your Film Roll is Empty
            </h2>
            <p className="mt-2.5 max-w-md text-sm leading-relaxed text-muted">
              Step behind the velvet curtain in Solo mode or invite a friend across the world for a synchronized Duo strip.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <IslandLink
                href="/solo"
                variant="light"
                size="md"
                leadingIcon={<Camera weight="light" className="h-4 w-4" />}
                icon={<ArrowUpRight weight="light" className="h-3.5 w-3.5" />}
              >
                Open Solo Booth
              </IslandLink>
              <IslandLink
                href="/room/new"
                variant="coral"
                size="md"
                leadingIcon={<Users weight="light" className="h-4 w-4" />}
                icon={<ArrowUpRight weight="light" className="h-3.5 w-3.5" />}
              >
                Start Duo Room
              </IslandLink>
            </div>
          </BezelCard>
        </Reveal>
      ) : (
        <div className="mt-12 grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
          {strips.map((record, index) => {
            const isDownloading = downloadingId === record.id;
            const isConfirmingDelete = confirmDeleteId === record.id;

            return (
              <Reveal key={record.id} delayMs={Math.min(index * 70, 350)}>
                <BezelCard
                  as="article"
                  variant="light"
                  radius="2xl"
                  className="koma-cv-auto group h-full transition-transform duration-700 ease-spring hover:-translate-y-1"
                  innerClassName="flex h-full flex-col overflow-hidden"
                >
                  {/* Clean Strip Thumbnail Stage (Zero Overlaid Pills) */}
                  <div className="relative flex h-60 items-center justify-center overflow-hidden bg-subtle p-5 sm:h-76 sm:p-6">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={record.thumbnailDataUrl}
                      alt={record.editor.title || 'Saved Koma strip'}
                      className="max-h-full max-w-full rounded-sm border border-line object-contain shadow-[0_20px_48px_-20px_rgba(0,0,0,0.22),0_6px_16px_-8px_rgba(0,0,0,0.09)] dark:shadow-[0_20px_48px_-16px_rgba(0,0,0,0.6)] transition-transform duration-700 ease-spring group-hover:scale-[1.03]"
                    />
                  </div>

                  {/* Metadata & Actions */}
                  <div className="flex flex-1 flex-col justify-between gap-5 p-5">
                    <div>
                      <div className="mb-2 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full border border-line bg-subtle px-2.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.16em] text-ink uppercase">
                          {modeLabel(record.mode)}
                        </span>
                        {record.hasLiveClips && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.16em] text-[#FAFAFA] uppercase">
                            <Sparkle weight="light" className="h-2.5 w-2.5" />
                            <span>LIVE</span>
                          </span>
                        )}
                      </div>
                      <h2 className="truncate font-display text-lg font-semibold tracking-[-0.015em] text-ink">
                        {record.editor.title || 'Untitled Strip'}
                      </h2>
                      <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-muted">
                        <span>{formatRecordDate(record)}</span>
                        <span className="uppercase">
                          {record.editor.layout.replace('-', ' ')}
                        </span>
                      </div>
                    </div>

                    {isConfirmingDelete ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-accent/35 bg-accent/10 px-3.5 py-2">
                        <span className="text-xs font-medium text-accent-fg">
                          Delete strip?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[38px] rounded-full border border-line-strong bg-surface px-3.5 py-1.5 text-xs font-medium text-ink transition-[background-color,transform] duration-500 ease-spring hover:bg-subtle active:scale-[0.97]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(record.id)}
                            className="min-h-[38px] rounded-full bg-accent px-3.5 py-1.5 text-xs font-medium text-[#FAFAFA] transition-[background-color,transform] duration-500 ease-spring hover:bg-accent-hover active:scale-[0.97]"
                          >
                            Confirm
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/solo?edit=${encodeURIComponent(record.id)}`}
                          className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-medium text-canvas transition-[background-color,transform] duration-500 ease-spring hover:bg-ink/90 active:scale-[0.98]"
                        >
                          <PencilSimple weight="light" className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Re-edit</span>
                        </Link>

                        <button
                          type="button"
                          disabled={isDownloading}
                          onClick={() => handleDownload(record)}
                          title="Download full-resolution PNG"
                          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full border border-line-strong bg-subtle px-3.5 py-2 text-xs font-medium text-ink transition-[background-color,transform,opacity] duration-500 ease-spring hover:bg-surface active:scale-[0.98] disabled:opacity-45"
                        >
                          {isDownloading ? (
                            <CircleNotch
                              weight="light"
                              className="h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <DownloadSimple
                              weight="light"
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          )}
                          <span>PNG</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(record.id)}
                          aria-label={`Delete ${record.editor.title || 'strip'}`}
                          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-muted transition-[background-color,color,border-color,transform] duration-500 ease-spring hover:border-accent/40 hover:bg-accent/10 hover:text-accent-fg active:scale-95"
                        >
                          <Trash weight="light" className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </BezelCard>
              </Reveal>
            );
          })}
        </div>
      )}
    </div>
  );
}
