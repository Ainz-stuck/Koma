export function HeroStripShowcase() {
  return (
    <div className="mx-auto w-full max-w-[420px] lg:max-w-[440px]">
      <figure className="group relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-line bg-surface koma-shadow-ambient">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/hero-duo-strip.jpg"
          alt="Four-frame Koma Duo photo strip on warm archival paper"
          width={900}
          height={1200}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          className="h-full w-full object-cover transition-transform duration-700 ease-spring group-hover:scale-[1.025]"
        />
      </figure>
    </div>
  );
}
