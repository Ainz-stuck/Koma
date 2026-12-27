'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowUpRight,
  FilmStrip,
  Moon,
  Sparkle,
  SpeakerHigh,
  SpeakerSlash,
  Sun,
  X,
} from '@phosphor-icons/react';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { isMuted, toggleMuted } from '@/lib/sound';

const DRAWER_LINKS = [
  {
    label: 'Studio Home',
    note: 'Editorial launcher & booth cabinets',
    href: '/?home=1',
    delayClass: 'delay-75',
  },
  {
    label: 'Start Duo Room',
    note: 'Synchronized live split-screen session',
    href: '/room/new',
    delayClass: 'delay-100',
  },
  {
    label: 'Solo Booth',
    note: 'Private darkroom countdown capture',
    href: '/solo',
    delayClass: 'delay-150',
  },
  {
    label: 'Upload & Craft',
    note: 'Compose prints from your camera roll',
    href: '/solo?mode=upload',
    delayClass: 'delay-200',
  },
  {
    label: 'Film Roll',
    note: 'Your saved archival strips & exports',
    href: '/gallery',
    delayClass: 'delay-250',
  },
] as const;

export function Navbar() {
  const pathname = usePathname();
  const [muted, setMuted] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  useFocusTrap(drawerRef, menuOpen, {
    onEscape: closeMenu,
    returnFocusRef: menuBtnRef,
  });

  useEffect(() => {
    setMuted(isMuted());
    const onMuteChange = (e: Event) => {
      const detail = (e as CustomEvent<{ muted?: boolean }>).detail;
      if (typeof detail?.muted === 'boolean') {
        setMuted(detail.muted);
      } else {
        setMuted(isMuted());
      }
    };
    window.addEventListener('koma:mute-change', onMuteChange);
    window.addEventListener('storage', onMuteChange);
    return () => {
      window.removeEventListener('koma:mute-change', onMuteChange);
      window.removeEventListener('storage', onMuteChange);
    };
  }, []);

  // Sync theme state from html.dark and cross-tab storage updates
  useEffect(() => {
    const syncTheme = () => {
      setIsDark(document.documentElement.classList.contains('dark'));
    };
    syncTheme();

    const onStorage = (e: StorageEvent) => {
      if (e.key !== 'koma:theme') return;
      const nextDark =
        e.newValue === 'dark' ||
        (e.newValue !== 'light' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.classList.toggle('dark', nextDark);
      setIsDark(nextDark);
    };

    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Close drawer automatically on route change
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Prevent background scroll while drawer is open (Escape & focus handled by useFocusTrap)
  useEffect(() => {
    if (!menuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [menuOpen]);

  const handleToggleMute = () => {
    setMuted(toggleMuted());
  };

  const handleToggleTheme = () => {
    const nextDark = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', nextDark);
    try {
      localStorage.setItem('koma:theme', nextDark ? 'dark' : 'light');
    } catch {
      // Ignore storage access errors in restricted contexts
    }
    setIsDark(nextDark);
  };

  const isStudio = pathname === '/' || pathname.startsWith('/room');
  const isSolo = pathname.startsWith('/solo');
  const isGallery = pathname.startsWith('/gallery');

  return (
    <>
      <header className="fixed top-4 left-1/2 z-40 w-max max-w-[calc(100vw-1.5rem)] -translate-x-1/2">
        <div
          className={`flex h-12 items-center gap-1 rounded-full border px-1.5 transition-[background-color,border-color,box-shadow,color] duration-300 ease-spring ${
            menuOpen
              ? 'koma-nav-pill-open border-white/15 shadow-[0_14px_40px_-14px_rgba(0,0,0,0.45)]'
              : 'koma-nav-pill border-line-strong shadow-[0_10px_32px_-16px_rgba(17,17,19,0.16)] dark:shadow-[0_12px_36px_-14px_rgba(0,0,0,0.5)]'
          }`}
        >
          {/* Brand Emblem */}
          <Link
            href="/?home=1"
            onClick={() => setMenuOpen(false)}
            className="group inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full py-1 pl-1.5 pr-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <span
              className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-transform duration-300 ease-spring group-hover:scale-105 ${
                menuOpen ? 'bg-[#F5F5F7] text-[#0E0E10]' : 'bg-ink text-canvas'
              }`}
            >
              <span className="h-3.5 w-3.5 rounded-full border border-current/35" />
              <span className="absolute h-1.5 w-1.5 rounded-full bg-accent" />
            </span>
            <span
              className={`font-display text-base font-semibold tracking-tight transition-colors duration-200 ${
                menuOpen ? 'text-[#F5F5F7]' : 'text-ink'
              }`}
            >
              Koma
            </span>
          </Link>

          {/* Primary Pill Links (Desktop) */}
          <nav
            className="hidden items-center gap-0.5 md:flex"
            aria-label="Primary"
          >
            <span
              className={`mx-1 h-4 w-px ${
                menuOpen ? 'bg-white/15' : 'bg-line-strong'
              }`}
              aria-hidden="true"
            />

            <Link
              href="/?home=1"
              aria-current={isStudio ? 'page' : undefined}
              className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-medium transition-[background-color,color,transform] duration-200 ease-spring active:scale-[0.98] ${
                menuOpen
                  ? isStudio
                    ? 'bg-[#F5F5F7] text-[#0E0E10]'
                    : 'text-[#F5F5F7]/75 hover:bg-white/10 hover:text-[#F5F5F7]'
                  : isStudio
                    ? 'bg-ink text-canvas'
                    : 'text-muted hover:bg-subtle hover:text-ink'
              }`}
            >
              <Sparkle size={14} weight="light" aria-hidden="true" />
              <span>Studio</span>
            </Link>

            <Link
              href="/solo"
              aria-current={isSolo ? 'page' : undefined}
              className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-medium transition-[background-color,color,transform] duration-200 ease-spring active:scale-[0.98] ${
                menuOpen
                  ? isSolo
                    ? 'bg-[#F5F5F7] text-[#0E0E10]'
                    : 'text-[#F5F5F7]/75 hover:bg-white/10 hover:text-[#F5F5F7]'
                  : isSolo
                    ? 'bg-ink text-canvas'
                    : 'text-muted hover:bg-subtle hover:text-ink'
              }`}
            >
              <span>Solo</span>
            </Link>

            <Link
              href="/gallery"
              aria-current={isGallery ? 'page' : undefined}
              className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-medium transition-[background-color,color,transform] duration-200 ease-spring active:scale-[0.98] ${
                menuOpen
                  ? isGallery
                    ? 'bg-[#F5F5F7] text-[#0E0E10]'
                    : 'text-[#F5F5F7]/75 hover:bg-white/10 hover:text-[#F5F5F7]'
                  : isGallery
                    ? 'bg-ink text-canvas'
                    : 'text-muted hover:bg-subtle hover:text-ink'
              }`}
            >
              <FilmStrip size={14} weight="light" aria-hidden="true" />
              <span>Film Roll</span>
            </Link>
          </nav>

          <span
            className={`mx-0.5 h-4 w-px ${
              menuOpen ? 'bg-white/15' : 'bg-line-strong'
            }`}
            aria-hidden="true"
          />

          {/* 1-Click Light/Dark Theme Toggle */}
          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-pressed={isDark}
            title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className={`relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-[background-color,color,transform] duration-200 ease-spring active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 after:absolute after:-inset-1 sm:after:inset-0 ${
              menuOpen
                ? 'bg-white/[0.08] text-[#F5F5F7] hover:bg-white/[0.16]'
                : 'text-muted hover:bg-subtle hover:text-ink'
            }`}
          >
            <Moon size={15} weight="light" className="block dark:hidden" aria-hidden="true" />
            <Sun size={15} weight="light" className="hidden dark:block" aria-hidden="true" />
          </button>

          {/* SFX Mute Toggle */}
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute studio sounds' : 'Mute studio sounds'}
            aria-pressed={muted}
            title={muted ? 'Unmute studio sounds' : 'Mute studio sounds'}
            className={`relative inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-medium transition-[background-color,color,transform] duration-200 ease-spring active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 after:absolute after:-inset-1 sm:after:inset-0 ${
              menuOpen
                ? 'bg-white/[0.08] text-[#F5F5F7] hover:bg-white/[0.16]'
                : muted
                  ? 'bg-subtle text-muted hover:text-ink'
                  : 'text-ink hover:bg-subtle'
            }`}
          >
            {muted ? (
              <SpeakerSlash size={15} weight="light" className="text-accent-fg" aria-hidden="true" />
            ) : (
              <SpeakerHigh size={15} weight="light" aria-hidden="true" />
            )}
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.16em] sm:inline">
              {muted ? 'Muted' : 'SFX'}
            </span>
          </button>

          {/* 2-Line Morphing Hamburger Button */}
          <button
            ref={menuBtnRef}
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-controls="koma-studio-menu"
            aria-label={
              menuOpen ? 'Close navigation menu' : 'Open navigation menu'
            }
            className={`relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-[background-color,color,transform] duration-200 ease-spring active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 after:absolute after:-inset-1 sm:after:inset-0 ${
              menuOpen
                ? 'bg-[#F5F5F7] text-[#0E0E10]'
                : 'bg-ink text-canvas hover:bg-ink/90'
            }`}
          >
            <span
              className={`absolute h-[1.5px] w-3.5 rounded-full bg-current transition-transform duration-300 ease-spring ${
                menuOpen
                  ? 'translate-y-0 rotate-45'
                  : '-translate-y-[3px] rotate-0'
              }`}
            />
            <span
              className={`absolute h-[1.5px] w-3.5 rounded-full bg-current transition-transform duration-300 ease-spring ${
                menuOpen
                  ? 'translate-y-0 -rotate-45'
                  : 'translate-y-[3px] rotate-0'
              }`}
            />
          </button>
        </div>
      </header>

      {/* Full-Screen Editorial Overlay Menu */}
      <div
        ref={drawerRef}
        id="koma-studio-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Studio navigation"
        aria-hidden={!menuOpen}
        inert={!menuOpen ? true : undefined}
        tabIndex={-1}
        onClick={(e) => {
          if (e.target === e.currentTarget) setMenuOpen(false);
        }}
        className={`koma-nav-overlay fixed inset-0 z-30 flex flex-col justify-center px-6 transition-opacity duration-300 ease-spring sm:px-10 ${
          menuOpen
            ? 'pointer-events-auto opacity-100'
            : 'pointer-events-none opacity-0'
        }`}
      >
        <div
          className="mx-auto w-full max-w-3xl pt-16"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-8 flex items-center justify-between gap-4">
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.26em] text-[#9E9EA9]">
              Koma Studio · Directory
            </p>
            <button
              type="button"
              tabIndex={menuOpen ? 0 : -1}
              onClick={() => setMenuOpen(false)}
              aria-label="Close navigation menu"
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3.5 text-xs font-medium text-[#F5F5F7] transition-[background-color,transform] duration-200 ease-spring hover:bg-white/[0.16] active:scale-[0.97]"
            >
              <X size={14} weight="light" aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>

          <nav
            aria-label="Full-screen studio directory"
            className="divide-y divide-white/10"
          >
            {DRAWER_LINKS.map((item) => (
              <div key={item.href} className="overflow-hidden py-3 sm:py-4">
                <Link
                  href={item.href}
                  tabIndex={menuOpen ? 0 : -1}
                  onClick={() => setMenuOpen(false)}
                  className={`group flex items-center justify-between gap-4 transition-[transform,opacity,color] duration-500 ease-spring ${
                    menuOpen
                      ? `${item.delayClass} translate-y-0 opacity-100`
                      : 'delay-0 translate-y-8 opacity-0'
                  }`}
                >
                  <div>
                    <span className="block font-display text-3xl font-medium tracking-tight text-[#F5F5F7] transition-colors duration-200 group-hover:text-accent-fg sm:text-5xl">
                      {item.label}
                    </span>
                    <span className="mt-1 block text-xs text-[#9E9EA9] sm:text-sm">
                      {item.note}
                    </span>
                  </div>

                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/[0.07] text-[#F5F5F7]/85 transition-[transform,background-color,color,border-color] duration-300 ease-spring group-hover:translate-x-0.5 group-hover:-translate-y-[1px] group-hover:scale-105 group-hover:border-accent group-hover:bg-accent group-hover:text-[#FAFAFA]">
                    <ArrowUpRight size={18} weight="light" />
                  </span>
                </Link>
              </div>
            ))}
          </nav>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6 font-mono text-[10px] uppercase tracking-[0.22em] text-[#9E9EA9]">
            <span>Solo &amp; Real-Time Duo · 300 DPI Archival Prints</span>
            <span>Press ESC to close</span>
          </div>
        </div>
      </div>
    </>
  );
}
