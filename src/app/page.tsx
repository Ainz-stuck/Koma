'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Camera,
  FilmStrip,
  MagicWand,
  Sparkle,
  UploadSimple,
  Users,
} from '@phosphor-icons/react';
import {
  BezelCard,
  Eyebrow,
  IslandLink,
  Reveal,
} from '@/components/ui/StudioPrimitives';
import { HeroStripShowcase } from '@/components/home/HeroStripShowcase';
import {
  getBoothStyleById,
  getFilterById,
  getFrameThemeById,
} from '@/lib/presets';
import { listStrips } from '@/lib/galleryDb';
import type { BoothStyleId, SavedStripRecord } from '@/types/booth';

const BENTO_ORDER: Array<{
  id: BoothStyleId;
  spanClass: string;
  bezelVariant: 'dark' | 'light' | 'cream';
  badge: string;
  editionNumber: string;
  delayMs: number;
}> = [
  {
    id: 'velvet',
    spanClass: 'md:col-span-7',
    bezelVariant: 'dark',
    badge: 'Silver Noir',
    editionNumber: '01',
    delayMs: 0,
  },
  {
    id: 'classic',
    spanClass: 'md:col-span-5',
    bezelVariant: 'light',
    badge: 'Warm 35mm',
    editionNumber: '02',
    delayMs: 90,
  },
  {
    id: 'k-trend',
    spanClass: 'md:col-span-4',
    bezelVariant: 'cream',
    badge: 'Life4Cuts',
    editionNumber: '03',
    delayMs: 140,
  },
  {
    id: 'meme',
    spanClass: 'md:col-span-4',
    bezelVariant: 'light',
    badge: 'Party Flash',
    editionNumber: '04',
    delayMs: 200,
  },
  {
    id: 'upload',
    spanClass: 'md:col-span-4',
    bezelVariant: 'dark',
    badge: 'Camera Roll',
    editionNumber: '05',
    delayMs: 260,
  },
];

/* ── Bespoke Miniature Editorial Previews Inside Each Bento Cabinet ───────── */

function VelvetCurtainArtwork() {
  return (
    <div className="relative overflow-hidden rounded-[1.15rem] bg-[#2D0C12] p-4 ring-1 ring-brass/35">
      {/* Pleated crimson velvet drapery SVG backdrop */}
      <svg
        viewBox="0 0 420 180"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="velvet-fold" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#140407" stopOpacity="0.65" />
            <stop offset="45%" stopColor="#8F2234" stopOpacity="0.4" />
            <stop offset="70%" stopColor="#D66875" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#140407" stopOpacity="0.68" />
          </linearGradient>
          <radialGradient id="velvet-spot" cx="50%" cy="8%" r="72%">
            <stop offset="0%" stopColor="#F4D79A" stopOpacity="0.34" />
            <stop offset="55%" stopColor="#C69B52" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#120406" stopOpacity="0" />
          </radialGradient>
        </defs>
        {Array.from({ length: 12 }).map((_, i) => (
          <rect
            key={i}
            x={i * 35}
            y={0}
            width={36}
            height={180}
            fill="url(#velvet-fold)"
          />
        ))}
        <rect width="420" height="180" fill="url(#velvet-spot)" />
        {/* Art Deco brass inner frame */}
        <rect
          x="10"
          y="10"
          width="400"
          height="160"
          rx="10"
          fill="none"
          stroke="#C69B52"
          strokeOpacity="0.45"
          strokeWidth="1"
        />
      </svg>

      {/* Content atop pleated velvet */}
      <div className="relative z-10">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-[#16070A]/80 px-2.5 py-0.5 font-mono text-[9px] font-medium tracking-[0.2em] text-[#F1D494] uppercase ring-1 ring-brass/35">
            Signature Cabinet · Silver Noir
          </span>
          <div className="flex -space-x-1">
            {['#3B1117', '#C69B52', '#141210'].map((hex) => (
              <span
                key={hex}
                className="h-3.5 w-3.5 rounded-full ring-1 ring-[#F1D494]/60"
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        {/* Miniature 3-frame silver-gelatin film triptych */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="relative aspect-[4/3] overflow-hidden rounded-[4px] bg-[#171311] ring-1 ring-brass/35"
            >
              <div
                className="h-full w-full"
                style={{
                  background:
                    idx === 1
                      ? 'radial-gradient(circle at 50% 30%, #7C7368 0%, #2F2A25 58%, #12100E 100%)'
                      : 'linear-gradient(145deg, #524B44 0%, #24201C 55%, #110F0D 100%)',
                }}
              />
              <span className="absolute right-1.5 bottom-1 font-mono text-[8px] tracking-[0.14em] text-[#F1D494]/85">
                0{idx + 1}A
              </span>
            </div>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between font-mono text-[9px] tracking-[0.18em] text-[#F1D494]/80 uppercase">
          <span>Velvet Gold Border</span>
          <span>Noir 1930 · Velvet Curtain</span>
        </div>
      </div>
    </div>
  );
}

function StyleCabinetPreview({
  styleId,
  badge,
  swatches,
  filterName,
  frameName,
  cssFilter,
}: {
  styleId: BoothStyleId;
  badge: string;
  swatches: [string, string, string];
  filterName: string;
  frameName: string;
  cssFilter: string;
}) {
  if (styleId === 'velvet') {
    return <VelvetCurtainArtwork />;
  }

  const isDarkPreview = styleId === 'upload';
  const surfaceClass =
    styleId === 'classic'
      ? 'bg-[#F8F3EA] text-ink ring-1 ring-ink/[0.08]'
      : styleId === 'k-trend'
        ? 'bg-gradient-to-b from-[#DDEBFB] via-[#ECF1FD] to-[#FBE7F0] text-[#334062] ring-1 ring-[#B9CEF2]/70'
        : styleId === 'meme'
          ? 'bg-[#FFF7F0] text-[#8E1D17] ring-1 ring-[#D94B38]/30'
          : 'bg-[#1D1916] text-ivory ring-1 ring-ivory/[0.1]';

  return (
    <div
      className={`relative overflow-hidden rounded-[1.15rem] p-3.5 ${surfaceClass}`}
    >
      {/* Subtle pattern flourishes matching each studio theme */}
      {styleId === 'meme' ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-1.5 opacity-80"
          style={{
            backgroundImage:
              'repeating-linear-gradient(90deg, #D94B38 0 10px, transparent 10px 20px)',
          }}
        />
      ) : null}

      {styleId === 'k-trend' ? (
        <svg
          viewBox="0 0 240 80"
          className="pointer-events-none absolute right-0 bottom-0 h-14 w-36 opacity-55"
          aria-hidden="true"
        >
          <circle cx="170" cy="64" r="22" fill="#FFFFFF" />
          <circle cx="198" cy="58" r="26" fill="#FFFFFF" />
          <circle cx="226" cy="66" r="18" fill="#FFFFFF" />
        </svg>
      ) : null}

      <div className="relative z-10">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`rounded-full px-2.5 py-0.5 font-mono text-[9px] font-medium tracking-[0.18em] uppercase ${
              isDarkPreview
                ? 'bg-ivory/10 text-brass ring-1 ring-ivory/10'
                : 'bg-ink/[0.06] text-current'
            }`}
          >
            {badge}
          </span>
          <div className="flex -space-x-1">
            {swatches.map((hex) => (
              <span
                key={hex}
                className="h-3.5 w-3.5 rounded-full ring-1 ring-ivory/80"
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        {/* Miniature 2-frame editorial contact diptych */}
        <div className="mt-3.5 grid grid-cols-2 gap-2">
          <div
            className="aspect-[4/3] rounded-[4px] ring-1 ring-ink/10"
            style={{
              background: `linear-gradient(135deg, ${swatches[0]}, ${swatches[1]})`,
              filter: cssFilter,
            }}
          />
          <div
            className="aspect-[4/3] rounded-[4px] ring-1 ring-ink/10"
            style={{
              background: `linear-gradient(135deg, ${swatches[1]}, ${swatches[2]})`,
              filter: cssFilter,
            }}
          />
        </div>

        <div className="mt-2.5 flex items-center justify-between font-mono text-[9px] tracking-[0.14em] opacity-75 uppercase">
          <span>{frameName}</span>
          <span>{filterName}</span>
        </div>
      </div>
    </div>
  );
}

/* ── Home Page ────────────────────────────────────────────────────────────── */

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
        // IndexedDB unavailable (private mode / SSR fallback): hide section cleanly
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
      {/* ── SECTION 1: EDITORIAL SPLIT HERO + Z-AXIS CASCADE ────────────────── */}
      <section className="pt-28 pb-24 lg:pt-36 lg:pb-32">
        <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-12 lg:gap-12">
          {/* Left Editorial Typography & Control Console */}
          <div className="w-full lg:col-span-7">
            <Reveal>
              <Eyebrow dot>Analog Photo-Automat · Solo &amp; Live Duo</Eyebrow>

              <h1 className="mt-7 font-display text-5xl leading-[0.98] font-medium tracking-[-0.03em] text-ink sm:text-6xl lg:text-[4.4rem]">
                Step behind the velvet curtain,{' '}
                <span className="italic text-coral">together.</span>
              </h1>

              <p className="mt-6 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
                Shoot synchronized split-screen photo strips with a friend
                anywhere in the world, or step in solo. Pick your best four,
                co-decorate live with stickers &amp; ink, and print at
                300&nbsp;DPI.
              </p>
            </Reveal>

            {/* Primary CTA + Machined Double-Bezel 5-Letter Room Code Console */}
            <Reveal delayMs={80}>
              <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:items-center">
                <IslandLink
                  href="/room/new"
                  variant="coral"
                  size="lg"
                  leadingIcon={<Users size={18} weight="light" />}
                  icon={<ArrowUpRight size={17} weight="light" />}
                  className="w-full justify-between sm:w-auto sm:justify-center"
                >
                  Start Duo Room
                </IslandLink>

                <BezelCard
                  variant="light"
                  radius="xl"
                  className="w-full sm:max-w-[300px] sm:flex-1"
                  innerClassName="p-1.5"
                >
                  <form
                    onSubmit={handleJoinSubmit}
                    className="flex items-center gap-1.5"
                  >
                    <input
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
                      placeholder="5-LETTER CODE"
                      aria-label="5-letter Duo room code"
                      className="w-full min-w-0 bg-transparent px-3.5 py-2 font-mono text-xs font-semibold tracking-[0.22em] text-ink uppercase placeholder:font-normal placeholder:tracking-[0.14em] placeholder:text-muted/65 focus:outline-none sm:text-sm"
                    />
                    <button
                      type="submit"
                      disabled={joinCode.length < 5}
                      className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-ink px-4 font-sans text-xs font-medium text-ivory transition-[transform,background-color,opacity] duration-500 ease-spring hover:bg-[#24201c] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      Join
                    </button>
                  </form>
                </BezelCard>
              </div>

              {joinError ? (
                <p
                  className="mt-2.5 pl-1 font-mono text-xs text-coral"
                  role="alert"
                >
                  {joinError}
                </p>
              ) : null}

              {/* Refined Secondary Pills */}
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <IslandLink
                  href="/solo"
                  variant="light"
                  size="sm"
                  leadingIcon={
                    <Camera size={15} weight="light" className="text-coral" />
                  }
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
                      weight="light"
                      className="text-brass"
                    />
                  }
                >
                  Upload Photos
                </IslandLink>

                <span className="inline-flex items-center gap-1.5 pl-1 font-mono text-[10px] tracking-[0.18em] text-muted uppercase">
                  <Sparkle size={13} weight="light" className="text-brass" />
                  <span>No account · Local Film Roll</span>
                </span>
              </div>
            </Reveal>
          </div>

          {/* Right Art-Directed Z-Axis Cascade Strip Showcase */}
          <div className="w-full lg:col-span-5">
            <Reveal delayMs={140}>
              <HeroStripShowcase />
            </Reveal>
          </div>
        </div>
      </section>

      {/* ── SECTION 2: ASYMMETRICAL 12-COL BENTO BOOTH CABINETS ─────────────── */}
      <section
        className="border-t border-ink/[0.07] py-24 lg:py-32"
        aria-labelledby="styles-heading"
      >
        <Reveal>
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div>
              <Eyebrow>Curated Booth Cabinets</Eyebrow>
              <h2
                id="styles-heading"
                className="mt-4 font-display text-3xl leading-[1.06] font-medium tracking-[-0.02em] text-ink sm:text-4xl lg:text-[2.75rem]"
              >
                Pick a studio aesthetic
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-muted sm:text-base">
              Every cabinet loads its signature film stock, archival border
              pack, and virtual split-screen backdrop.
            </p>
          </div>
        </Reveal>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-12">
          {BENTO_ORDER.map((item) => {
            const style = getBoothStyleById(item.id);
            const filter = getFilterById(style.filter);
            const frame = getFrameThemeById(style.frameTheme);
            const isDark = item.bezelVariant === 'dark';
            const isVelvet = item.id === 'velvet';
            const isUpload = item.id === 'upload';

            return (
              <Reveal
                key={style.id}
                delayMs={item.delayMs}
                className={`${item.spanClass} h-full`}
              >
                <BezelCard
                  variant={item.bezelVariant}
                  radius="2xl"
                  className="h-full transition-transform duration-700 ease-spring hover:-translate-y-1"
                  innerClassName="flex h-full flex-col justify-between p-5 sm:p-6"
                >
                  <div>
                    <StyleCabinetPreview
                      styleId={style.id}
                      badge={item.badge}
                      swatches={style.swatches}
                      filterName={filter.name}
                      frameName={frame.name}
                      cssFilter={filter.cssFilter}
                    />

                    <div className="mt-5 flex items-baseline justify-between gap-3">
                      <h3
                        className={`font-display text-xl font-medium tracking-tight sm:text-2xl ${
                          isVelvet
                            ? 'text-[#F1D494]'
                            : isDark
                              ? 'text-ivory'
                              : 'text-ink'
                        }`}
                      >
                        {style.name}
                      </h3>
                      <span
                        className={`font-mono text-[10px] tracking-[0.2em] uppercase ${
                          isVelvet
                            ? 'text-brass/80'
                            : isDark
                              ? 'text-ivory/45'
                              : 'text-muted/75'
                        }`}
                      >
                        No. {item.editionNumber}
                      </span>
                    </div>

                    <p
                      className={`mt-2 text-sm leading-relaxed ${
                        isDark ? 'text-ivory/65' : 'text-muted'
                      }`}
                    >
                      {style.tagline}
                    </p>
                  </div>

                  {/* Cabinet Launch Controls */}
                  <div className="mt-6 flex flex-wrap items-center gap-2.5 pt-2">
                    {isUpload ? (
                      <IslandLink
                        href="/solo?mode=upload&style=upload"
                        variant="coral"
                        size="sm"
                        leadingIcon={<UploadSimple size={15} weight="light" />}
                        icon={<ArrowUpRight size={14} weight="light" />}
                        className="w-full justify-between"
                      >
                        Upload &amp; Craft
                      </IslandLink>
                    ) : (
                      <>
                        <IslandLink
                          href={`/room/new?style=${style.id}`}
                          variant="coral"
                          size="sm"
                          leadingIcon={<Users size={14} weight="light" />}
                          icon={<ArrowUpRight size={14} weight="light" />}
                          className="flex-1 justify-between"
                        >
                          Duo
                        </IslandLink>
                        <IslandLink
                          href={`/solo?style=${style.id}`}
                          variant={isDark ? 'dark' : 'light'}
                          size="sm"
                          leadingIcon={<Camera size={14} weight="light" />}
                          className="flex-1"
                        >
                          Solo
                        </IslandLink>
                      </>
                    )}
                  </div>
                </BezelCard>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* ── SECTION 3: RECENT FILM ROLL (Auto-hides when empty) ─────────────── */}
      {recentStrips.length > 0 ? (
        <section
          className="border-t border-ink/[0.07] py-24"
          aria-labelledby="roll-heading"
        >
          <Reveal>
            <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
              <div>
                <Eyebrow dot>Saved On This Device</Eyebrow>
                <h2
                  id="roll-heading"
                  className="mt-4 flex items-center gap-3 font-display text-3xl leading-[1.06] font-medium tracking-[-0.02em] text-ink sm:text-4xl"
                >
                  <FilmStrip
                    size={30}
                    weight="light"
                    className="shrink-0 text-coral"
                  />
                  <span>Recent Film Roll</span>
                </h2>
              </div>

              <IslandLink
                href="/gallery"
                variant="light"
                size="sm"
                icon={<ArrowUpRight size={14} weight="light" />}
              >
                Open Film Roll
              </IslandLink>
            </div>
          </Reveal>

          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {recentStrips.map((strip, idx) => (
              <Reveal key={strip.id} delayMs={idx * 80} className="h-full">
                <Link
                  href={`/solo?edit=${encodeURIComponent(strip.id)}`}
                  className="group block h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/40 rounded-[2rem]"
                >
                  <BezelCard
                    variant="light"
                    radius="2xl"
                    className="h-full transition-transform duration-700 ease-spring group-hover:-translate-y-1"
                    innerClassName="flex h-full flex-col p-4"
                  >
                    <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden rounded-[1.15rem] bg-cream p-3 ring-1 ring-ink/[0.05]">
                      {strip.thumbnailDataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={strip.thumbnailDataUrl}
                          alt={strip.editor.title || 'Saved Koma strip'}
                          className="max-h-full max-w-full rounded-[3px] object-contain koma-shadow-ambient transition-transform duration-700 ease-spring group-hover:scale-[1.03]"
                        />
                      ) : (
                        <MagicWand
                          size={24}
                          weight="light"
                          className="text-muted/45"
                        />
                      )}

                      <span className="absolute top-2.5 left-2.5 rounded-full bg-ink px-2.5 py-0.5 font-mono text-[9px] font-medium tracking-[0.16em] text-ivory uppercase">
                        {strip.mode}
                      </span>

                      {strip.hasLiveClips ? (
                        <span className="absolute top-2.5 right-2.5 rounded-full bg-coral px-2 py-0.5 font-mono text-[9px] font-medium tracking-[0.16em] text-ivory uppercase">
                          Live
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-3.5 flex items-baseline justify-between gap-2 px-1">
                      <span className="truncate font-display text-base font-medium text-ink">
                        {strip.editor.title || 'KOMA STUDIO'}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] tracking-[0.12em] text-muted">
                        {strip.editor.dateText}
                      </span>
                    </div>
                  </BezelCard>
                </Link>
              </Reveal>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
