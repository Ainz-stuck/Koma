import Image from 'next/image';

export function HeroStripShowcase() {
  return (
    <div className="mx-auto w-full max-w-[420px] lg:max-w-[440px]">
      <figure className="group relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-line bg-surface koma-shadow-ambient">
        <Image
          src="/images/hero-duo-strip.webp"
          alt="Four-frame Koma Duo photo strip on warm archival paper"
          width={900}
          height={1200}
          priority
          fetchPriority="high"
          sizes="(min-width: 1024px) 440px, (min-width: 640px) 420px, 92vw"
          className="h-full w-full object-cover transition-transform duration-700 ease-spring group-hover:scale-[1.025]"
        />
      </figure>
    </div>
  );
}
