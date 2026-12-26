'use client';

import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ComponentProps,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import Link from 'next/link';

function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

/* ── BezelCard (Double-Bezel / Doppelrand Enclosure) ──────────────────────── */

type BezelVariant = 'light' | 'cream' | 'dark';
type BezelRadius = 'xl' | '2xl';
type BezelElement = 'div' | 'section' | 'article' | 'aside';

export interface BezelCardProps
  extends Omit<HTMLAttributes<HTMLElement>, 'className' | 'children'> {
  variant?: BezelVariant;
  radius?: BezelRadius;
  className?: string;
  innerClassName?: string;
  children: ReactNode;
  as?: BezelElement;
}

const BEZEL_OUTER_RADIUS: Record<BezelRadius, string> = {
  xl: 'rounded-[1.75rem]',
  '2xl': 'rounded-[2rem]',
};

const BEZEL_INNER_RADIUS: Record<BezelRadius, string> = {
  xl: 'rounded-[calc(1.75rem-0.375rem)]',
  '2xl': 'rounded-[calc(2rem-0.375rem)]',
};

const BEZEL_OUTER_VARIANT: Record<BezelVariant, string> = {
  light: 'bg-ink/[0.035] ring-1 ring-ink/[0.06]',
  cream: 'bg-ink/[0.035] ring-1 ring-ink/[0.06]',
  dark: 'bg-ivory/[0.045] ring-1 ring-ivory/[0.09]',
};

const BEZEL_INNER_VARIANT: Record<BezelVariant, string> = {
  light:
    'bg-ivory text-ink ring-1 ring-ink/[0.05] shadow-[inset_0_1px_1px_rgba(255,255,255,0.9),0_24px_60px_-24px_rgba(22,19,17,0.14),0_4px_16px_-6px_rgba(22,19,17,0.06)]',
  cream:
    'bg-cream text-ink ring-1 ring-ink/[0.05] shadow-[inset_0_1px_1px_rgba(255,255,255,0.85),0_20px_50px_-24px_rgba(22,19,17,0.12),0_4px_14px_-6px_rgba(22,19,17,0.05)]',
  dark:
    'bg-[#161310] text-ivory ring-1 ring-ivory/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_60px_-24px_rgba(13,11,9,0.28)]',
};

export function BezelCard({
  variant = 'light',
  radius = '2xl',
  className,
  innerClassName,
  children,
  as: Tag = 'div',
  ...rest
}: BezelCardProps) {
  return (
    <Tag
      className={cx(
        'p-1.5',
        BEZEL_OUTER_RADIUS[radius],
        BEZEL_OUTER_VARIANT[variant],
        className
      )}
      {...rest}
    >
      <div
        className={cx(
          'h-full w-full',
          BEZEL_INNER_RADIUS[radius],
          BEZEL_INNER_VARIANT[variant],
          innerClassName
        )}
      >
        {children}
      </div>
    </Tag>
  );
}

/* ── IslandButton & IslandLink (Button-in-Button Magnetic Pill CTAs) ──────── */

type IslandVariant = 'coral' | 'ink' | 'light' | 'dark';
type IslandSize = 'sm' | 'md' | 'lg';

interface IslandVisualProps {
  variant?: IslandVariant;
  size?: IslandSize;
  icon?: ReactNode;
  leadingIcon?: ReactNode;
  children: ReactNode;
  className?: string;
}

export type IslandButtonProps = IslandVisualProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'className'>;

export type IslandLinkProps = IslandVisualProps &
  Omit<ComponentProps<typeof Link>, 'children' | 'className'>;

const ISLAND_VARIANT: Record<IslandVariant, string> = {
  coral:
    'bg-coral text-ivory shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_18px_36px_-16px_rgba(217,75,56,0.45)] hover:bg-coral-dark',
  ink:
    'bg-ink text-ivory shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_18px_36px_-18px_rgba(22,19,17,0.28)] hover:bg-[#24201c]',
  light:
    'bg-ivory text-ink ring-1 ring-ink/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_14px_30px_-18px_rgba(22,19,17,0.16)] hover:bg-cream',
  dark:
    'bg-ivory/[0.08] text-ivory ring-1 ring-ivory/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] hover:bg-ivory/[0.14]',
};

const ISLAND_WELL_VARIANT: Record<IslandVariant, string> = {
  coral: 'bg-ivory/18 text-ivory',
  ink: 'bg-ivory/12 text-ivory',
  light: 'bg-ink/[0.06] text-ink',
  dark: 'bg-ivory/[0.12] text-ivory',
};

const ISLAND_SIZE_WITH_ICON: Record<IslandSize, string> = {
  sm: 'pl-4 pr-1.5 py-1.5 gap-2.5 text-xs',
  md: 'pl-5 pr-1.5 py-1.5 gap-3 text-sm',
  lg: 'pl-6 pr-2 py-2 gap-3.5 text-sm sm:text-base',
};

const ISLAND_SIZE_PLAIN: Record<IslandSize, string> = {
  sm: 'px-4 py-2 gap-2 text-xs',
  md: 'px-5 py-2.5 gap-2 text-sm',
  lg: 'px-6 py-3 gap-2.5 text-sm sm:text-base',
};

const ISLAND_WELL_SIZE: Record<IslandSize, string> = {
  sm: 'h-7 w-7',
  md: 'h-8 w-8',
  lg: 'h-9 w-9',
};

function getIslandClasses(
  variant: IslandVariant,
  size: IslandSize,
  hasIcon: boolean,
  className?: string
): string {
  return cx(
    'group inline-flex items-center justify-center rounded-full font-medium select-none',
    'transition-[transform,background-color,color,box-shadow] duration-700 ease-[cubic-bezier(0.32,0.72,0,1)]',
    'active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/40',
    'disabled:pointer-events-none disabled:opacity-45',
    ISLAND_VARIANT[variant],
    hasIcon ? ISLAND_SIZE_WITH_ICON[size] : ISLAND_SIZE_PLAIN[size],
    className
  );
}

function IslandInner({
  variant,
  size,
  leadingIcon,
  icon,
  children,
}: {
  variant: IslandVariant;
  size: IslandSize;
  leadingIcon?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      {leadingIcon ? (
        <span className="inline-flex shrink-0 items-center justify-center">
          {leadingIcon}
        </span>
      ) : null}
      <span>{children}</span>
      {icon ? (
        <span
          className={cx(
            'inline-flex shrink-0 items-center justify-center rounded-full',
            'transition-transform duration-700 ease-[cubic-bezier(0.32,0.72,0,1)]',
            'group-hover:translate-x-0.5 group-hover:-translate-y-[1px] group-hover:scale-105',
            ISLAND_WELL_SIZE[size],
            ISLAND_WELL_VARIANT[variant]
          )}
        >
          {icon}
        </span>
      ) : null}
    </>
  );
}

export function IslandButton({
  variant = 'coral',
  size = 'md',
  icon,
  leadingIcon,
  children,
  className,
  type = 'button',
  ...rest
}: IslandButtonProps) {
  return (
    <button
      type={type}
      className={getIslandClasses(variant, size, Boolean(icon), className)}
      {...rest}
    >
      <IslandInner
        variant={variant}
        size={size}
        leadingIcon={leadingIcon}
        icon={icon}
      >
        {children}
      </IslandInner>
    </button>
  );
}

export function IslandLink({
  variant = 'coral',
  size = 'md',
  icon,
  leadingIcon,
  children,
  className,
  ...rest
}: IslandLinkProps) {
  return (
    <Link
      className={getIslandClasses(variant, size, Boolean(icon), className)}
      {...rest}
    >
      <IslandInner
        variant={variant}
        size={size}
        leadingIcon={leadingIcon}
        icon={icon}
      >
        {children}
      </IslandInner>
    </Link>
  );
}

/* ── Eyebrow (Microscopic Pill Tag) ───────────────────────────────────────── */

export interface EyebrowProps {
  children: ReactNode;
  tone?: 'light' | 'dark';
  dot?: boolean;
  className?: string;
}

export function Eyebrow({
  children,
  tone = 'light',
  dot = false,
  className,
}: EyebrowProps) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-2 rounded-full px-3.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.22em]',
        tone === 'dark'
          ? 'bg-ivory/[0.07] text-ivory/80 ring-1 ring-ivory/[0.12]'
          : 'bg-cream/90 text-muted ring-1 ring-ink/[0.08]',
        className
      )}
    >
      {dot ? (
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full bg-coral"
          aria-hidden="true"
        />
      ) : null}
      <span>{children}</span>
    </span>
  );
}

/* ── Reveal (IntersectionObserver Scroll-Entry Choreography) ──────────────── */

export interface RevealProps {
  children: ReactNode;
  delayMs?: number;
  className?: string;
}

export function Reveal({ children, delayMs = 0, className }: RevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      typeof IntersectionObserver === 'undefined'
    ) {
      setVisible(true);
      return;
    }

    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.unobserve(entry.target);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -32px 0px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={cx(
        'koma-reveal transition-[transform,opacity,filter] duration-[800ms] ease-[cubic-bezier(0.32,0.72,0,1)]',
        visible
          ? 'translate-y-0 opacity-100 blur-0'
          : 'translate-y-10 opacity-0 blur-[4px]',
        className
      )}
    >
      {children}
    </div>
  );
}
