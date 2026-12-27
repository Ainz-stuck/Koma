import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowUpRight,
  Camera,
  UploadSimple,
  Users,
} from '@phosphor-icons/react/dist/ssr';
import { KomaLogo } from '@/components/brand/KomaLogo';
import { IslandLink, Reveal } from '@/components/ui/StudioPrimitives';
import { HeroStripShowcase } from '@/components/home/HeroStripShowcase';
import { FeatureSpotlight } from '@/components/home/FeatureSpotlight';
import { JoinRoomForm } from '@/components/home/JoinRoomForm';
import { RecentFilmRoll } from '@/components/home/RecentFilmRoll';
import {
  getBoothStyleById,
  getFilterById,
  getFrameThemeById,
} from '@/lib/presets';
import type { BoothStyleId } from '@/types/booth';

const BENTO_STYLES: Array<{
  id: BoothStyleId;
  spanClass: string;
  image: string;
  imageClass: string;
  sizes: string;
  alt: string;
  delayMs: number;
}> = [
  {
    id: 'velvet',
    spanClass: 'md:col-span-7',
    image: '/images/style-velvet.webp',
    imageClass: 'aspect-[16/10] md:aspect-auto md:h-64',
    sizes: '(min-width: 1024px) 620px, (min-width: 768px) 58vw, 96vw',
    alt: '1930s Velvet Automat black and white portrait strip with crimson drapes',
    delayMs: 0,
  },
  {
    id: 'classic',
    spanClass: 'md:col-span-5',
    image: '/images/style-classic.webp',
    imageClass: 'aspect-[16/10] md:aspect-auto md:h-64',
    sizes: '(min-width: 1024px) 440px, (min-width: 768px) 42vw, 96vw',
    alt: 'Classic Studio warm 35mm analog photo strip on archival paper',
    delayMs: 70,
  },
  {
    id: 'k-trend',
    spanClass: 'md:col-span-4',
    image: '/images/style-ktrend.webp',
    imageClass: 'aspect-[4/3]',
    sizes: '(min-width: 1024px) 360px, (min-width: 768px) 33vw, 96vw',
    alt: 'Korean Trend soft pastel Seoul Life4Cuts photo strip aesthetic',
    delayMs: 120,
  },
  {
    id: 'meme',
    spanClass: 'md:col-span-4',
    image: '/images/style-meme.webp',
    imageClass: 'aspect-[4/3]',
    sizes: '(min-width: 1024px) 360px, (min-width: 768px) 33vw, 96vw',
    alt: 'Meme and Pose Booth hard 35mm party flash strip with checkered border',
    delayMs: 170,
  },
  {
    id: 'upload',
    spanClass: 'md:col-span-4',
    image: '/images/style-upload.webp',
    imageClass: 'aspect-[4/3]',
    sizes: '(min-width: 1024px) 360px, (min-width: 768px) 33vw, 96vw',
    alt: 'Upload and Craft instant print collage made from camera roll photos',
    delayMs: 220,
  },
];

export default function HomePage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
      {/* SECTION 1: ASYMMETRIC SPLIT HERO (IMMEDIATE LCP PAINT, NO REVEAL DELAY) */}
      <section className="pt-[calc(6rem+env(safe-area-inset-top))] pb-12 lg:pb-20">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="w-full lg:col-span-7">
            <h1 className="font-display text-4xl leading-[1.1] font-semibold tracking-[-0.03em] text-ink pb-1 sm:text-5xl lg:text-[3.75rem]">
              Shoot together,
              <br className="hidden sm:inline" /> from{' '}
              <span className="italic text-accent-fg">anywhere.</span>
            </h1>

            <p className="mt-5 max-w-lg text-base leading-relaxed text-muted sm:text-lg">
              Live split-screen Duo rooms, AR face props, and 300 DPI strips
              straight from your browser. No account needed.
            </p>

            <div className="mt-8 flex flex-col gap-3.5 sm:flex-row sm:items-start">
              <IslandLink
                href="/room/new"
                variant="coral"
                size="lg"
                leadingIcon={<Users size={18} weight="regular" aria-hidden="true" />}
                icon={<ArrowUpRight size={17} weight="regular" aria-hidden="true" />}
                className="w-full justify-between whitespace-nowrap sm:w-auto sm:justify-center"
              >
                Start Duo Room
              </IslandLink>

              <JoinRoomForm />
            </div>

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
                    aria-hidden="true"
                  />
                }
                className="min-h-[40px] whitespace-nowrap"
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
                    aria-hidden="true"
                  />
                }
                className="min-h-[40px] whitespace-nowrap"
              >
                Upload Photos
              </IslandLink>
            </div>
          </div>

          <div className="w-full lg:col-span-5">
            <HeroStripShowcase />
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
                    className={`relative w-full overflow-hidden bg-subtle ${item.imageClass}`}
                  >
                    <Image
                      src={item.image}
                      alt={item.alt}
                      width={1200}
                      height={900}
                      sizes={item.sizes}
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
                            <UploadSimple size={15} weight="regular" aria-hidden="true" />
                          }
                          icon={<ArrowUpRight size={14} weight="regular" aria-hidden="true" />}
                          className="min-h-[40px] w-full justify-between whitespace-nowrap"
                        >
                          Upload &amp; Craft
                        </IslandLink>
                      ) : (
                        <>
                          <IslandLink
                            href={`/room/new?style=${style.id}`}
                            variant="coral"
                            size="sm"
                            leadingIcon={<Users size={14} weight="regular" aria-hidden="true" />}
                            icon={<ArrowUpRight size={14} weight="regular" aria-hidden="true" />}
                            className="min-h-[40px] flex-1 justify-between whitespace-nowrap"
                          >
                            Duo
                          </IslandLink>
                          <IslandLink
                            href={`/solo?style=${style.id}`}
                            variant="light"
                            size="sm"
                            leadingIcon={<Camera size={14} weight="regular" aria-hidden="true" />}
                            className="min-h-[40px] flex-1 whitespace-nowrap"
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
      <RecentFilmRoll />

      <footer className="border-t border-line py-8 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
          <Link
            href="/"
            aria-label="Koma home"
            className="group inline-flex rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <KomaLogo variant="full" size="sm" />
          </Link>
          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-6 text-sm text-muted"
          >
            <Link
              href="/solo"
              className="py-1 transition-colors hover:text-ink focus-visible:outline-none focus-visible:underline"
            >
              Solo
            </Link>
            <Link
              href="/room/new"
              className="py-1 transition-colors hover:text-ink focus-visible:outline-none focus-visible:underline"
            >
              Duo
            </Link>
            <Link
              href="/gallery"
              className="py-1 transition-colors hover:text-ink focus-visible:outline-none focus-visible:underline"
            >
              Film Roll
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
