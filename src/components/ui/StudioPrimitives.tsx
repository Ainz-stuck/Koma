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

/* BezelCard: Crisp single-border architectural card */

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

const BEZEL_RADIUS: Record<BezelRadius, string> = {
  xl: 'rounded-xl',
  '2xl': 'rounded-2xl',
};

const BEZEL_VARIANT: Record<BezelVariant, string> = {
  light:
    'border border-line bg-surface text-ink shadow-[0_1px_2px_rgba(17,17,19,0.04)] dark:shadow-none',
  cream: 'border border-line bg-subtle text-ink',
  dark: 'border border-white/10 bg-[#161619] text-[#F5F5F7]',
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
      className={cx(BEZEL_RADIUS[radius], BEZEL_VARIANT[variant], className)}
      {...rest}
    >
      {innerClassName ? (
        <div className={cx('h-full w-full', innerClassName)}>{children}</div>
      ) : (
        children
      )}
    </Tag>
  );
}

/* IslandButton & IslandLink: Tactile pill CTAs */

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
  coral: 'bg-accent text-[#FAFAFA] hover:bg-accent-hover',
  ink: 'bg-ink text-canvas hover:bg-ink/90',
  light:
    'bg-surface text-ink border border-line-strong hover:bg-subtle',
  dark:
    'bg-white/[0.08] text-[#F5F5F7] border border-white/[0.14] hover:bg-white/[0.14]',
};

const ISLAND_WELL_VARIANT: Record<IslandVariant, string> = {
  coral: 'bg-white/20 text-[#FAFAFA]',
  ink: 'bg-canvas/15 text-canvas',
  light: 'bg-ink/[0.06] text-ink',
  dark: 'bg-white/[0.12] text-[#F5F5F7]',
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
    'group inline-flex items-center justify-center whitespace-nowrap rounded-full font-medium select-none',
    'transition-[transform,background-color,color,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]',
    'active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50',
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
            'transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]',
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

/* Eyebrow: Editorial pill label */

export interface EyebrowProps {
  children: ReactNode;
  tone?: 'light' | 'dark';
  /** Accepted for compatibility; decorative dots are off by default. Use `live` for semantic live status. */
  dot?: boolean;
  live?: boolean;
  className?: string;
}

export function Eyebrow({
  children,
  tone = 'light',
  dot: _dot = false,
  live = false,
  className,
}: EyebrowProps) {
  void _dot;
  return (
    <span
      className={cx(
        'inline-flex items-center gap-2 rounded-full px-3.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.22em]',
        tone === 'dark'
          ? 'border border-white/[0.12] bg-white/[0.08] text-[#F5F5F7]/80'
          : 'border border-line bg-subtle text-muted',
        className
      )}
    >
      {live ? (
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
          aria-hidden="true"
        />
      ) : null}
      <span>{children}</span>
    </span>
  );
}

/* Reveal: IntersectionObserver scroll-entry choreography (transform + opacity only) */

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
        'koma-reveal transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]',
        visible ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0',
        className
      )}
    >
      {children}
    </div>
  );
}
