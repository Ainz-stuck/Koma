'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, FilmStrip, MagicWand } from '@phosphor-icons/react';
import { IslandLink, Reveal } from '@/components/ui/StudioPrimitives';
import { listStrips } from '@/lib/galleryDb';
import type { SavedStripRecord } from '@/types/booth';

export function RecentFilmRoll() {
  const [recentStrips, setRecentStrips] = useState<SavedStripRecord[]>([]);

  useEffect(() => {
    let active = true;
    listStrips()
      .then((strips) => {
        if (!active) return;
        const sorted = [...strips].sort((a, b) => b.createdAt - a.createdAt);
        setRecentStrips(sorted.slice(0, 4));
      })
      .catch(() => {
        // IndexedDB unavailable (private mode or SSR fallback): keep section hidden
      });
    return () => {
      active = false;
    };
  }, []);

  if (recentStrips.length === 0) return null;

  return (
    <section
      className="border-t border-line py-16 lg:py-20"
      aria-labelledby="roll-heading"
    >
      <Reveal>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <h2
            id="roll-heading"
            className="flex items-center gap-3 font-display text-3xl leading-[1.1] font-semibold tracking-[-0.025em] text-ink sm:text-4xl"
          >
            <FilmStrip
              size={28}
              weight="regular"
              className="shrink-0 text-accent-fg"
              aria-hidden="true"
            />
            <span>Recent Film Roll</span>
          </h2>

          <IslandLink
            href="/gallery"
            variant="light"
            size="sm"
            icon={<ArrowUpRight size={14} weight="regular" aria-hidden="true" />}
            className="self-start whitespace-nowrap sm:self-auto"
          >
            Open Film Roll
          </IslandLink>
        </div>
      </Reveal>

      <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {recentStrips.map((strip, idx) => (
          <Reveal key={strip.id} delayMs={idx * 70} className="h-full">
            <Link
              href={`/solo?edit=${encodeURIComponent(strip.id)}`}
              className="koma-cv-auto group flex h-full flex-col rounded-2xl border border-line bg-surface p-3.5 transition-[transform,border-color] duration-500 ease-spring hover:-translate-y-0.5 hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            >
              <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl bg-subtle p-3">
                {strip.thumbnailDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={strip.thumbnailDataUrl}
                    alt={strip.editor.title || 'Saved Koma strip'}
                    loading="lazy"
                    decoding="async"
                    className="max-h-full max-w-full rounded-[3px] object-contain koma-shadow-ambient transition-transform duration-700 ease-spring group-hover:scale-[1.03]"
                  />
                ) : (
                  <MagicWand
                    size={24}
                    weight="regular"
                    className="text-muted/50"
                    aria-hidden="true"
                  />
                )}
              </div>

              <div className="mt-3 flex flex-col gap-2 px-0.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-display text-sm font-semibold text-ink">
                    {strip.editor.title || 'KOMA STUDIO'}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] tracking-[0.08em] text-muted">
                    {strip.editor.dateText}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-line bg-subtle px-2.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.14em] text-muted uppercase">
                    {strip.mode}
                  </span>
                  {strip.hasLiveClips ? (
                    <span className="rounded-full bg-accent/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-[0.14em] text-accent-fg uppercase">
                      Live
                    </span>
                  ) : null}
                </div>
              </div>
            </Link>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
