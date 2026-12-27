export interface KomaEmblemProps {
  size?: number;
  tone?: 'auto' | 'dark' | 'light';
  className?: string;
}

/**
 * Crisp transparent SVG reproduction of the Koma viewfinder-lens brand emblem.
 * In dark mode / dark surfaces, the outer ring flips to light ink while the
 * inner lens rings stay dark against the crimson glass.
 */
export function KomaEmblem({
  size = 28,
  tone = 'auto',
  className,
}: KomaEmblemProps) {
  const outerRingClass =
    tone === 'dark'
      ? 'stroke-[#F5F5F7]'
      : tone === 'light'
        ? 'stroke-[#1A1A1A]'
        : 'stroke-[#1A1A1A] dark:stroke-[#F5F5F7]';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Four viewfinder pink corner brackets */}
      <g
        stroke="#FF5C97"
        strokeWidth="2.8"
        strokeLinecap="square"
        strokeLinejoin="miter"
      >
        <path d="M3.5 13V3.5H13" />
        <path d="M51 3.5H60.5V13" />
        <path d="M3.5 51V60.5H13" />
        <path d="M51 60.5H60.5V51" />
      </g>

      {/* Outer lens ring */}
      <circle
        cx="32"
        cy="32"
        r="24.2"
        strokeWidth="3.2"
        className={outerRingClass}
      />

      {/* Crimson lens body (subtle breathing gap inside outer ring) */}
      <circle cx="32" cy="32" r="20.4" fill="#B81D38" />

      {/* Concentric inner aperture rings */}
      <circle cx="32" cy="32" r="13.4" stroke="#1A1A1A" strokeWidth="2.4" />
      <circle cx="32" cy="32" r="10.8" stroke="#FF5C97" strokeWidth="2.9" />
      <circle
        cx="32"
        cy="32"
        r="7.6"
        fill="#B81D38"
        stroke="#1A1A1A"
        strokeWidth="3"
      />

      {/* 4-point crisp white lens glint star */}
      <path
        d="M25.6 18.2C26.1 22.8 27.3 24.4 32 25.1C27.3 25.8 26.1 27.4 25.6 32.1C25.1 27.4 23.9 25.8 19.2 25.1C23.9 24.4 25.1 22.8 25.6 18.2Z"
        fill="#FFFFFF"
      />

      {/* Upper-right shutter gold dot riding the outer ring */}
      <circle cx="49.8" cy="15.6" r="2.9" fill="#FFD23F" />
    </svg>
  );
}

export interface KomaLogoProps {
  variant?: 'compact' | 'full' | 'emblem';
  tone?: 'auto' | 'dark' | 'light';
  size?: 'sm' | 'md';
  className?: string;
}

export function KomaLogo({
  variant = 'compact',
  tone = 'auto',
  size = 'md',
  className,
}: KomaLogoProps) {
  const wordmarkClass =
    tone === 'dark'
      ? 'text-[#F5F5F7]'
      : tone === 'light'
        ? 'text-[#1A1A1A]'
        : 'text-ink';

  const taglineClass =
    tone === 'dark'
      ? 'text-[#FF5C97]'
      : tone === 'light'
        ? 'text-[#B81D38]'
        : 'text-[#B81D38] dark:text-[#FF5C97]';

  if (variant === 'emblem') {
    const px = size === 'sm' ? 28 : 36;
    return <KomaEmblem size={px} tone={tone} className={className} />;
  }

  if (variant === 'full') {
    const emblemPx = size === 'sm' ? 38 : 46;
    return (
      <span
        className={['inline-flex items-center gap-3 select-none', className]
          .filter(Boolean)
          .join(' ')}
      >
        <KomaEmblem
          size={emblemPx}
          tone={tone}
          className="shrink-0 transition-transform duration-300 ease-spring group-hover:scale-105"
        />
        <span className="flex flex-col">
          <span
            className={`font-display leading-none font-extrabold tracking-[-0.04em] lowercase ${
              size === 'sm' ? 'text-[1.45rem]' : 'text-[1.75rem]'
            } ${wordmarkClass}`}
          >
            koma
          </span>
          <span
            className="mt-1 h-[2px] w-full rounded-full bg-[#B81D38]"
            aria-hidden="true"
          />
          <span
            className={`mt-1 font-mono text-[8.5px] font-semibold tracking-[0.18em] uppercase ${taglineClass}`}
          >
            Same Photo Strip &middot; Anywhere
          </span>
        </span>
      </span>
    );
  }

  // 'compact' (Navbar pill & Share CTA)
  const emblemPx = size === 'sm' ? 24 : 28;
  return (
    <span
      className={['inline-flex items-center gap-2 select-none', className]
        .filter(Boolean)
        .join(' ')}
    >
      <KomaEmblem
        size={emblemPx}
        tone={tone}
        className="shrink-0 transition-transform duration-300 ease-spring group-hover:scale-105"
      />
      <span
        className={`font-display leading-none font-extrabold tracking-[-0.04em] lowercase transition-colors duration-200 ${
          size === 'sm' ? 'text-[1.05rem]' : 'text-[1.2rem]'
        } ${wordmarkClass}`}
      >
        koma
      </span>
    </span>
  );
}
