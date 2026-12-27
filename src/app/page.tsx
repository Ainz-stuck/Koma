'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Camera,
  FilmStrip,
  MagicWand,
  UploadSimple,
  Users,
} from '@phosphor-icons/react';
import { IslandLink, Reveal } from '@/components/ui/StudioPrimitives';
import { HeroStripShowcase } from '@/components/home/HeroStripShowcase';
import { FeatureSpotlight } from '@/components/home/FeatureSpotlight';
import {
  getBoothStyleById,
  getFilterById,
  getFrameThemeById,
} from '@/lib/presets';
import { listStrips } from '@/lib/galleryDb';
import type { BoothStyleId, SavedStripRecord } from '@/types/booth';

const BENTO_STYLES: Array<{
  id: BoothStyleId;
  spanClass: string;
  image: string;
  imageClass: string;
  alt: string;
  delayMs: number;
}> = [
  {
    id: 'velvet',
    spanClass: 'md:col-span-7',
    image: '/images/style-velvet.jpg',
    imageClass: 'aspect-[16/10] md:aspect-auto md:h-64',
    alt: '1930s Velvet Automat black and white portrait strip with crimson drapes',
    delayMs: 0,
  },
  {
    id: 'classic',
    spanClass: 'md:col-span-5',
    image: '/images/style-classic.jpg',
    imageClass: 'aspect-[16/10] md:aspect-auto md:h-64',
    alt: 'Classic Studio warm 35mm analog photo strip on archival paper',
    delayMs: 70,
  },
  {
    id: 'k-trend',
    spanClass: 'md:col-span-4',
    image: '/images/style-ktrend.jpg',
    imageClass: 'aspect-[4/3]',
    alt: 'Korean Trend soft pastel Seoul Life4Cuts photo strip aesthetic',
    delayMs: 120,
  },
  {
    id: 'meme',
    spanClass: 'md:col-span-4',
    image: '/images/style-meme.jpg',
    imageClass: 'aspect-[4/3]',
    alt: 'Meme and Pose Booth hard 35mm party flash strip with checkered border',
    delayMs: 170,
  },
  {
    id: 'upload',
    spanClass: 'md:col-span-4',
    image: '/images/style-upload.jpg',
    imageClass: 'aspect-[4/3]',
    alt: 'Upload and Craft instant print collage made from camera roll photos',
    delayMs: 220,
  },
];

export default function HomePage() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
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

  const handleJoinSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = joinCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length !== 5) {
      setJoinError('Enter a 5-character room code.');
      return;
    }
    setJoinError(null);
    router.push(`/room/${cleaned}`);
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
      {/* SECTION 1: ASYMMETRIC SPLIT HERO */}
      <section className="pt-20 pb-14 lg:pt-24 lg:pb-20">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="w-full lg:col-span-7">
            <Reveal>
              <h1 className="font-display text-4xl leading-[1.1] font-semibold tracking-[-0.03em] text-ink pb-1 sm:text-5xl lg:text-[3.75rem]">
                Shoot together,
                <br className="hidden sm:inline" /> from{' '}
                <span className="italic text-accent-fg">anywhere.</span>
              </h1>

              <p className="mt-5 max-w-lg text-base leading-relaxed text-muted sm:text-lg">
                Live split-screen Duo rooms, AR face props, and 300 DPI strips
                straight from your browser. No account needed.
              </p>
            </Reveal>

            <Reveal delayMs={70}>
              <div className="mt-8 flex flex-col gap-3.5 sm:flex-row sm:items-center">
                <IslandLink
                  href="/room/new"
                  variant="coral"
                  size="lg"
                  leadingIcon={<Users size={18} weight="regular" />}
                  icon={<ArrowUpRight size={17} weight="regular" />}
                  className="w-full justify-between whitespace-nowrap sm:w-auto sm:justify-center"
                >
                  Start Duo Room
                </IslandLink>

                <form
                  onSubmit={handleJoinSubmit}
                  className="flex w-full items-center gap-1.5 rounded-xl border border-line-strong bg-surface p-1.5 transition-colors focus-within:border-accent sm:max-w-[260px] sm:flex-1"
                >
                  <label htmlFor="duo-room-code" className="sr-only">
                    5-letter Duo room code
                  </label>
                  <input
                    id="duo-room-code"
                    type="text"
                    value={joinCode}
                    onChange={(e) => {
                      const next = e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, '')
                        .slice(0, 5);
                      setJoinCode(next);
                      if (joinError) setJoinError(null);
                    }}
                    maxLength={5}
                    placeholder="ROOM CODE"
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full min-w-0 bg-transparent px-3 py-1.5 font-mono text-xs font-semibold tracking-[0.2em] text-ink uppercase placeholder:font-medium placeholder:tracking-[0.14em] placeholder:text-muted focus:outline-none sm:text-sm"
                  />
                  <button
                    type="submit"
                    disabled={joinCode.length < 5}
                    className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-ink px-4 font-sans text-xs font-semibold text-canvas whitespace-nowrap transition-[transform,opacity] duration-300 ease-spring hover:opacity-90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Join
                  </button>
                </form>
              </div>

              {joinError ? (
                <p
                  className="mt-2.5 pl-1 font-mono text-xs text-accent-fg"
                  role="alert"
                >
                  {joinError}
                </p>
              ) : null}

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <IslandLink
                  href="/solo"
                  variant="light"
                  size="sm"
                  leadingIcon={
                    <Camera
                      size={15}
                      weight="regular"
                      className="text-accent-fg"
                    />
                  }
                  className="whitespace-nowrap"
                >
                  Solo Booth
                </IslandLink>

                <IslandLink
                  href="/solo?mode=upload"
                  variant="light"
                  size="sm"
                  leadingIcon={
                    <UploadSimple
                      size={15}
                      weight="regular"
                      className="text-muted"
                    />
                  }
                  className="whitespace-nowrap"
                >
                  Upload Photos
                </IslandLink>
              </div>
            </Reveal>
          </div>

          <div className="w-full lg:col-span-5">
            <Reveal delayMs={120}>
              <HeroStripShowcase />
            </Reveal>
          </div>
        </div>
      </section>

      {/* SECTION 2: INTERACTIVE FEATURE SPOTLIGHT */}
      <section
        className="border-t border-line py-16 lg:py-24"
        aria-labelledby="features-heading"
      >
        <Reveal>
          <h2
            id="features-heading"
            className="font-display text-3xl leading-[1.1] font-semibold tracking-[-0.025em] text-ink sm:text-4xl"
          >
            Built for live sessions
          </h2>
        </Reveal>

        <div className="mt-10">
          <Reveal delayMs={70}>
            <FeatureSpotlight />
          </Reveal>
        </div>
      </section>

      {/* SECTION 3: 5-STYLE PHOTOGRAPHIC BENTO */}
      <section
        className="border-t border-line py-16 lg:py-24"
        aria-labelledby="styles-heading"
      >
        <Reveal>
          <h2
            id="styles-heading"
            className="font-display text-3xl leading-[1.1] font-semibold tracking-[-0.025em] text-ink sm:text-4xl"
          >
            Five studio aesthetics
          </h2>
        </Reveal>

        <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-12">
          {BENTO_STYLES.map((item) => {
            const style = getBoothStyleById(item.id);
            const filter = getFilterById(style.filter);
            const frame = getFrameThemeById(style.frameTheme);
            const isUpload = item.id === 'upload';

            return (
              <Reveal
                key={style.id}
                delayMs={item.delayMs}
                className={`${item.spanClass} h-full`}
              >
                <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-[transform,border-color] duration-500 ease-spring hover:-translate-y-0.5 hover:border-line-strong">
                  <div
                    className={`w-full overflow-hidden bg-subtle ${item.imageClass}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.image}
                      alt={item.alt}
                      width={1200}
                      height={900}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-700 ease-spring group-hover:scale-[1.03]"
                    />
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
                    <div>
                      <h3 className="font-display text-lg font-semibold tracking-tight text-ink sm:text-xl">
                        {style.name}
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted">
                        {style.tagline}
                      </p>
                      <p className="mt-3 font-mono text-[11px] tracking-[0.08em] text-muted uppercase">
                        {frame.name} &middot; {filter.name}
                      </p>
                    </div>

                    <div className="mt-5 flex items-center gap-2.5 pt-1">
                      {isUpload ? (
                        <IslandLink
                          href="/solo?mode=upload&style=upload"
                          variant="coral"
                          size="sm"
                          leadingIcon={
                            <UploadSimple size={15} weight="regular" />
                          }
                          icon={<ArrowUpRight size={14} weight="regular" />}
                          className="w-full justify-between whitespace-nowrap"
                        >
                          Upload &amp; Craft
                        </IslandLink>
                      ) : (
                        <>
                          <IslandLink
                            href={`/room/new?style=${style.id}`}
                            variant="coral"
                            size="sm"
                            leadingIcon={<Users size={14} weight="regular" />}
                            icon={<ArrowUpRight size={14} weight="regular" />}
                            className="flex-1 justify-between whitespace-nowrap"
                          >
                            Duo
                          </IslandLink>
                          <IslandLink
                            href={`/solo?style=${style.id}`}
                            variant="light"
                            size="sm"
                            leadingIcon={<Camera size={14} weight="regular" />}
                            className="flex-1 whitespace-nowrap"
                          >
                            Solo
                          </IslandLink>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* SECTION 4: RECENT FILM ROLL (AUTO-HIDES WHEN EMPTY) + MINIMAL FOOTER */}
      {recentStrips.length > 0 ? (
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
                />
                <span>Recent Film Roll</span>
              </h2>

              <IslandLink
                href="/gallery"
                variant="light"
                size="sm"
                icon={<ArrowUpRight size={14} weight="regular" />}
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
                  className="group flex h-full flex-col rounded-2xl border border-line bg-surface p-3.5 transition-[transform,border-color] duration-500 ease-spring hover:-translate-y-0.5 hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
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
      ) : null}

      <footer className="border-t border-line py-8">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <span className="font-display text-sm font-semibold tracking-tight text-ink">
            Koma Studio
          </span>
          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-6 text-sm text-muted"
          >
            <Link
              href="/solo"
              className="transition-colors hover:text-ink focus-visible:outline-none focus-visible:underline"
            >
              Solo
            </Link>
            <Link
              href="/room/new"
              className="transition-colors hover:text-ink focus-visible:outline-none focus-visible:underline"
            >
              Duo
            </Link>
            <Link
              href="/gallery"
              className="transition-colors hover:text-ink focus-visible:outline-none focus-visible:underline"
            >
              Film Roll
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
