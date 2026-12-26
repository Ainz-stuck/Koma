'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowUpRight,
  FilmStrip,
  Sparkle,
  SpeakerHigh,
  SpeakerSlash,
} from '@phosphor-icons/react';

const MUTE_STORAGE_KEY = 'koma:muted';

function readStoredMute(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStoredMute(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
    window.dispatchEvent(
      new CustomEvent('koma:mute-change', { detail: { muted } })
    );
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

const DRAWER_LINKS = [
  {
    index: '01',
    label: 'Studio Home',
    note: 'Editorial launcher & booth cabinets',
    href: '/?home=1',
    delayClass: 'delay-100',
  },
  {
    index: '02',
    label: 'Start Duo Room',
    note: 'Synchronized live split-screen session',
    href: '/room/new',
    delayClass: 'delay-150',
  },
  {
    index: '03',
    label: 'Solo Booth',
    note: 'Private darkroom countdown capture',
    href: '/solo',
    delayClass: 'delay-200',
  },
  {
    index: '04',
    label: 'Upload & Craft',
    note: 'Compose prints from your camera roll',
    href: '/solo?mode=upload',
    delayClass: 'delay-250',
  },
  {
    index: '05',
    label: 'Film Roll',
    note: 'Your saved archival strips & exports',
    href: '/gallery',
    delayClass: 'delay-300',
  },
] as const;

export function Navbar() {
  const pathname = usePathname();
  const [muted, setMuted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMuted(readStoredMute());
    const onMuteChange = (e: Event) => {
      const detail = (e as CustomEvent<{ muted?: boolean }>).detail;
      if (typeof detail?.muted === 'boolean') {
        setMuted(detail.muted);
      } else {
        setMuted(readStoredMute());
      }
    };
    window.addEventListener('koma:mute-change', onMuteChange);
    window.addEventListener('storage', onMuteChange);
    return () => {
      window.removeEventListener('koma:mute-change', onMuteChange);
      window.removeEventListener('storage', onMuteChange);
    };
  }, []);

  // Close drawer automatically on route change
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Close drawer on Escape & prevent background scroll while open
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    writeStoredMute(next);
  };

  const isStudio = pathname === '/' || pathname.startsWith('/room');
  const isSolo = pathname.startsWith('/solo');
  const isGallery = pathname.startsWith('/gallery');

  return (
    <>
      <header className="fixed top-5 left-1/2 z-40 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2">
        <div
          className={`rounded-full p-1 backdrop-blur-2xl transition-[background-color,box-shadow,color] duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] ${
            menuOpen
              ? 'bg-ivory/[0.08] ring-1 ring-ivory/[0.16] shadow-[0_18px_48px_-18px_rgba(13,11,9,0.22)]'
              : 'bg-ivory/82 ring-1 ring-ink/[0.08] shadow-[0_14px_40px_-18px_rgba(22,19,17,0.18)]'
          }`}
        >
          <div
            className={`flex items-center gap-1 rounded-full px-1.5 py-1 transition-[background-color,box-shadow] duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] ${
              menuOpen
                ? 'bg-darkroom/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] ring-1 ring-ivory/[0.08]'
                : 'bg-ivory/75 shadow-[inset_0_1px_1px_rgba(255,255,255,0.92)] ring-1 ring-ink/[0.04]'
            }`}
          >
            {/* Brand Emblem */}
            <Link
              href="/?home=1"
              onClick={() => setMenuOpen(false)}
              className="group inline-flex items-center gap-2 rounded-full py-1 pl-1.5 pr-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/40"
            >
              <span
                className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-transform duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-105 ${
                  menuOpen
                    ? 'bg-ivory text-ink'
                    : 'bg-ink text-ivory shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
                }`}
              >
                <span className="h-3.5 w-3.5 rounded-full border border-brass/80" />
                <span className="absolute h-1.5 w-1.5 rounded-full bg-coral" />
              </span>
              <span
                className={`font-display text-lg font-semibold tracking-tight transition-colors duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                  menuOpen ? 'text-ivory' : 'text-ink'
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
                className={`mx-1 h-4 w-px transition-colors duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                  menuOpen ? 'bg-ivory/15' : 'bg-ink/10'
                }`}
                aria-hidden="true"
              />

              <Link
                href="/?home=1"
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] ${
                  menuOpen
                    ? isStudio
                      ? 'bg-ivory text-ink'
                      : 'text-ivory/75 hover:bg-ivory/10 hover:text-ivory'
                    : isStudio
                      ? 'bg-ink text-ivory'
                      : 'text-muted hover:bg-cream hover:text-ink'
                }`}
              >
                <Sparkle size={14} weight="light" />
                <span>Studio</span>
              </Link>

              <Link
                href="/solo"
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] ${
                  menuOpen
                    ? isSolo
                      ? 'bg-ivory text-ink'
                      : 'text-ivory/75 hover:bg-ivory/10 hover:text-ivory'
                    : isSolo
                      ? 'bg-ink text-ivory'
                      : 'text-muted hover:bg-cream hover:text-ink'
                }`}
              >
                <span>Solo</span>
              </Link>

              <Link
                href="/gallery"
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] ${
                  menuOpen
                    ? isGallery
                      ? 'bg-ivory text-ink'
                      : 'text-ivory/75 hover:bg-ivory/10 hover:text-ivory'
                    : isGallery
                      ? 'bg-ink text-ivory'
                      : 'text-muted hover:bg-cream hover:text-ink'
                }`}
              >
                <FilmStrip size={14} weight="light" />
                <span>Film Roll</span>
              </Link>
            </nav>

            <span
              className={`mx-0.5 h-4 w-px transition-colors duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                menuOpen ? 'bg-ivory/15' : 'bg-ink/10'
              }`}
              aria-hidden="true"
            />

            {/* SFX Mute Toggle */}
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute studio sounds' : 'Mute studio sounds'}
              aria-pressed={muted}
              title={muted ? 'Unmute studio sounds' : 'Mute studio sounds'}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-[background-color,color,transform] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/40 ${
                menuOpen
                  ? 'bg-ivory/[0.08] text-ivory/85 hover:bg-ivory/[0.15]'
                  : muted
                    ? 'bg-cream text-muted hover:text-ink'
                    : 'bg-ink/[0.04] text-ink hover:bg-cream'
              }`}
            >
              {muted ? (
                <SpeakerSlash size={15} weight="light" className="text-coral" />
              ) : (
                <SpeakerHigh size={15} weight="light" />
              )}
              <span className="hidden font-mono text-[10px] uppercase tracking-[0.18em] sm:inline">
                {muted ? 'Muted' : 'SFX'}
              </span>
            </button>

            {/* 2-Line Morphing Hamburger Button */}
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-controls="koma-studio-menu"
              aria-label={
                menuOpen ? 'Close navigation menu' : 'Open navigation menu'
              }
              className={`relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-[background-color,color,transform] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral/40 ${
                menuOpen
                  ? 'bg-ivory text-ink'
                  : 'bg-ink text-ivory hover:bg-[#24201c]'
              }`}
            >
              <span
                className={`absolute h-[1.5px] w-4 rounded-full bg-current transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                  menuOpen
                    ? 'translate-y-0 rotate-45'
                    : '-translate-y-[3.5px] rotate-0'
                }`}
              />
              <span
                className={`absolute h-[1.5px] w-4 rounded-full bg-current transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                  menuOpen
                    ? 'translate-y-0 -rotate-45'
                    : 'translate-y-[3.5px] rotate-0'
                }`}
              />
            </button>
          </div>
        </div>
      </header>

      {/* Full-Screen Editorial Glass Overlay Menu */}
      <div
        id="koma-studio-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Studio navigation"
        aria-hidden={!menuOpen}
        onClick={(e) => {
          if (e.target === e.currentTarget) setMenuOpen(false);
        }}
        className={`fixed inset-0 z-30 flex flex-col justify-center bg-darkroom/90 px-6 backdrop-blur-3xl transition-opacity duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] sm:px-10 ${
          menuOpen
            ? 'pointer-events-auto opacity-100'
            : 'pointer-events-none opacity-0'
        }`}
      >
        <div
          className="mx-auto w-full max-w-3xl pt-16"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="mb-8 font-mono text-[10px] font-medium uppercase tracking-[0.26em] text-ivory/45">
            Koma Analog Photo-Automat · Directory
          </p>

          <nav aria-label="Full-screen studio directory" className="divide-y divide-ivory/[0.08]">
            {DRAWER_LINKS.map((item) => (
              <div key={item.href} className="overflow-hidden py-3 sm:py-4">
                <Link
                  href={item.href}
                  tabIndex={menuOpen ? 0 : -1}
                  onClick={() => setMenuOpen(false)}
                  className={`group flex items-center justify-between gap-4 transition-[transform,opacity,color] duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    menuOpen
                      ? `${item.delayClass} translate-y-0 opacity-100`
                      : 'delay-0 translate-y-12 opacity-0'
                  }`}
                >
                  <div className="flex items-baseline gap-4 sm:gap-6">
                    <span className="font-mono text-xs tracking-[0.2em] text-brass/80">
                      {item.index}
                    </span>
                    <div>
                      <span className="block font-display text-3xl font-medium tracking-tight text-ivory transition-colors duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:text-coral sm:text-5xl">
                        {item.label}
                      </span>
                      <span className="mt-1 block text-xs text-ivory/50 sm:text-sm">
                        {item.note}
                      </span>
                    </div>
                  </div>

                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ivory/[0.07] text-ivory/80 ring-1 ring-ivory/[0.12] transition-[transform,background-color,color,box-shadow] duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:translate-x-0.5 group-hover:-translate-y-[1px] group-hover:scale-105 group-hover:bg-coral group-hover:text-ivory group-hover:ring-coral">
                    <ArrowUpRight size={18} weight="light" />
                  </span>
                </Link>
              </div>
            ))}
          </nav>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-ivory/[0.08] pt-6 font-mono text-[10px] uppercase tracking-[0.22em] text-ivory/40">
            <span>Solo &amp; Real-Time Duo · 300 DPI Archival Prints</span>
            <span>Press ESC to close</span>
          </div>
        </div>
      </div>
    </>
  );
}
