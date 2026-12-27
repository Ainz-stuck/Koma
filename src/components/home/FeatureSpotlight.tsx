'use client';

import { useState, type KeyboardEvent } from 'react';
import { Newspaper, Sparkle, Users } from '@phosphor-icons/react';

interface FeatureTab {
  id: string;
  title: string;
  description: string;
  image: string;
  alt: string;
  icon: 'duo' | 'ar' | 'press';
}

const FEATURES: FeatureTab[] = [
  {
    id: 'duo-pose',
    title: 'Live Duo & Pose Guides',
    description:
      'Clock-synced shutters, live WebRTC preview, and viewfinder Half-Heart and Pinky Promise guides.',
    image: '/images/feature-duo-pose.jpg',
    alt: 'Split-screen Live Duo booth with synced countdown and pose alignment guides',
    icon: 'duo',
  },
  {
    id: 'ar-props',
    title: 'AR Props & AI Scenes',
    description:
      'Seven in-browser AR face props paired with six panoramic split-screen backdrops.',
    image: '/images/feature-ar-props.jpg',
    alt: 'In-browser AR face props layered over a panoramic split-screen backdrop',
    icon: 'ar',
  },
  {
    id: 'press-editions',
    title: 'Press Editions & Stickers',
    description:
      'Broadsheet newspaper front pages, magazine covers, 11 frame packs, and live-synced custom photo stickers.',
    image: '/images/feature-press-edition.jpg',
    alt: 'Editorial newspaper front page and magazine cover photo layouts with custom stickers',
    icon: 'press',
  },
];

function FeatureIcon({
  icon,
  active,
}: {
  icon: FeatureTab['icon'];
  active: boolean;
}) {
  const cls = active ? 'text-accent-fg' : 'text-muted';
  switch (icon) {
    case 'duo':
      return <Users size={18} weight="regular" className={cls} />;
    case 'ar':
      return <Sparkle size={18} weight="regular" className={cls} />;
    case 'press':
      return <Newspaper size={18} weight="regular" className={cls} />;
  }
}

export function FeatureSpotlight() {
  const [activeIndex, setActiveIndex] = useState(0);
  const activeFeature = FEATURES[activeIndex];

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      const next = (idx + 1) % FEATURES.length;
      setActiveIndex(next);
      document.getElementById(`feature-tab-${FEATURES[next].id}`)?.focus();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = (idx - 1 + FEATURES.length) % FEATURES.length;
      setActiveIndex(prev);
      document.getElementById(`feature-tab-${FEATURES[prev].id}`)?.focus();
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:items-center lg:gap-10">
      <div
        role="tablist"
        aria-label="Koma studio features"
        aria-orientation="vertical"
        className="flex flex-col gap-2.5 md:col-span-5"
      >
        {FEATURES.map((feature, idx) => {
          const isActive = idx === activeIndex;
          return (
            <button
              key={feature.id}
              id={`feature-tab-${feature.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`feature-panel-${feature.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setActiveIndex(idx)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`group relative w-full rounded-2xl border px-5 py-4 text-left transition-[background-color,border-color,transform] duration-300 ease-spring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 active:scale-[0.99] ${
                isActive
                  ? 'border-line-strong bg-surface koma-shadow-ambient'
                  : 'border-transparent bg-transparent hover:border-line hover:bg-subtle/70'
              }`}
            >
              <div className="flex items-start gap-3.5">
                <span
                  className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors duration-300 ${
                    isActive
                      ? 'border-line bg-subtle'
                      : 'border-transparent bg-subtle/60 group-hover:bg-surface'
                  }`}
                >
                  <FeatureIcon icon={feature.icon} active={isActive} />
                </span>
                <div className="min-w-0">
                  <h3
                    className={`font-display text-base font-semibold tracking-tight transition-colors sm:text-lg ${
                      isActive ? 'text-ink' : 'text-ink/80 group-hover:text-ink'
                    }`}
                  >
                    {feature.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    {feature.description}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div
        id={`feature-panel-${activeFeature.id}`}
        role="tabpanel"
        aria-labelledby={`feature-tab-${activeFeature.id}`}
        className="md:col-span-7"
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-line bg-surface koma-shadow-ambient">
          {FEATURES.map((feature, idx) => {
            const isActive = idx === activeIndex;
            return (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={feature.id}
                src={feature.image}
                alt={isActive ? feature.alt : ''}
                aria-hidden={!isActive}
                width={1200}
                height={900}
                loading={idx === 0 ? 'eager' : 'lazy'}
                decoding="async"
                className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ease-spring ${
                  isActive
                    ? 'opacity-100'
                    : 'pointer-events-none opacity-0'
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
