'use client';

import { useMemo } from 'react';
import {
  ArrowCounterClockwise,
  ArrowUpRight,
  Check,
} from '@phosphor-icons/react';
import {
  BezelCard,
  Eyebrow,
  IslandButton,
  Reveal,
} from '@/components/ui/StudioPrimitives';
import { getFilterById } from '@/lib/presets';
import { playPhotoDrop } from '@/lib/sound';
import type { CapturedShot, FilterId } from '@/types/booth';

export interface ShotSelectorProps {
  shots: CapturedShot[];
  selectedIndices: number[];
  requiredCount: number;
  mode: 'solo' | 'duo';
  filterId?: FilterId;
  onToggleShot: (shotIndex: number) => void;
  onConfirm: () => void;
  onRetake?: () => void;
}

export function ShotSelector({
  shots,
  selectedIndices,
  requiredCount,
  mode,
  filterId = 'original',
  onToggleShot,
  onConfirm,
  onRetake,
}: ShotSelectorProps) {
  const filterDef = useMemo(() => getFilterById(filterId), [filterId]);
  const targetCount = Math.min(requiredCount, shots.length);
  const canConfirm = targetCount > 0 && selectedIndices.length === targetCount;

  const handleConfirm = () => {
    if (!canConfirm) return;
    playPhotoDrop();
    onConfirm();
  };

  return (
    <div className="min-h-[100dvh] bg-darkroom px-4 pt-24 pb-16 text-ivory sm:px-6">
      <div className="mx-auto max-w-5xl">
        {/* Lightbox Header */}
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ivory/[0.1] pb-6">
            <div>
              <Eyebrow tone="dark" dot>
                Darkroom Contact Sheet
              </Eyebrow>
              <h1 className="mt-3 font-display text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">
                Pick your best {targetCount}
              </h1>
              <p className="mt-2 max-w-xl text-sm text-ivory/65">
                {mode === 'duo'
                  ? 'Tap frames in the order you want them printed — both partners see selections live.'
                  : 'Tap frames in the exact order you want them arranged on your photo strip.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div
                className={`rounded-full px-3.5 py-1.5 font-mono text-xs font-medium ring-1 transition-[background-color,color,box-shadow] duration-300 ease-spring ${
                  canConfirm
                    ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/50'
                    : 'bg-ivory/[0.06] text-ivory/80 ring-ivory/[0.12]'
                }`}
              >
                {selectedIndices.length} / {targetCount} selected
              </div>

              {onRetake && (
                <button
                  type="button"
                  onClick={onRetake}
                  className="inline-flex items-center gap-1.5 rounded-full bg-ivory/[0.06] px-3.5 py-1.5 text-xs font-medium text-ivory/80 ring-1 ring-ivory/[0.12] transition-[transform,background-color,color] duration-300 ease-spring hover:bg-ivory/[0.14] hover:text-ivory active:scale-[0.98]"
                >
                  <ArrowCounterClockwise size={14} weight="light" />
                  <span>Retake All</span>
                </button>
              )}
            </div>
          </div>
        </Reveal>

        {/* Contact Sheet Grid — Double-Bezel Dark Frames */}
        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5">
          {shots.map((shot, idx) => {
            const orderPos = selectedIndices.indexOf(shot.index);
            const isSelected = orderPos >= 0;
            const isFull =
              !isSelected && selectedIndices.length >= targetCount;
            const isDuoShot = Boolean(shot.leftDataUrl && shot.rightDataUrl);

            return (
              <Reveal key={shot.id} delayMs={Math.min(idx * 50, 250)}>
                <button
                  type="button"
                  onClick={() => onToggleShot(shot.index)}
                  aria-pressed={isSelected}
                  className={`group block w-full rounded-[1.75rem] p-1.5 text-left transition-[transform,opacity,background-color,box-shadow] duration-500 ease-spring focus-visible:ring-2 focus-visible:ring-coral focus-visible:outline-none active:scale-[0.985] ${
                    isSelected
                      ? 'bg-coral/22 ring-1 ring-coral shadow-[0_0_0_3px_rgba(217,75,56,0.22),0_24px_50px_-24px_rgba(217,75,56,0.4)]'
                      : isFull
                        ? 'bg-ivory/[0.03] opacity-55 ring-1 ring-ivory/[0.07] hover:opacity-80'
                        : 'bg-ivory/[0.05] ring-1 ring-ivory/[0.1] hover:-translate-y-0.5 hover:ring-brass/55'
                  }`}
                >
                  <div className="flex flex-col overflow-hidden rounded-[calc(1.75rem-0.375rem)] bg-[#161310] p-2.5 ring-1 ring-ivory/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                    {/* Frame photo */}
                    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-black ring-1 ring-ivory/[0.07]">
                      {isDuoShot ? (
                        <div
                          className="grid h-full w-full grid-cols-2"
                          style={{ filter: filterDef.cssFilter }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={shot.leftDataUrl}
                            alt={`Shot ${shot.index + 1} left`}
                            className="h-full w-full object-cover"
                          />
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={shot.rightDataUrl}
                            alt={`Shot ${shot.index + 1} right`}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={shot.dataUrl}
                          alt={`Shot ${shot.index + 1}`}
                          className="h-full w-full object-cover transition-transform duration-700 ease-spring group-hover:scale-[1.03]"
                          style={{ filter: filterDef.cssFilter }}
                        />
                      )}

                      {/* Numbered Coral Selection Badge (no backdrop-blur) */}
                      {isSelected ? (
                        <span className="absolute top-2.5 right-2.5 flex h-8 min-w-8 items-center justify-center rounded-full bg-coral px-2 font-mono text-xs font-semibold text-ivory shadow-[0_10px_20px_-8px_rgba(217,75,56,0.55)]">
                          #{orderPos + 1}
                        </span>
                      ) : (
                        <span className="absolute top-2.5 right-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-darkroom/85 font-mono text-[10px] text-ivory/80 ring-1 ring-ivory/25">
                          {String(shot.index + 1).padStart(2, '0')}
                        </span>
                      )}

                      {((shot.liveFrames && shot.liveFrames.length > 0) ||
                        (shot.leftLiveFrames &&
                          shot.leftLiveFrames.length > 0) ||
                        (shot.rightLiveFrames &&
                          shot.rightLiveFrames.length > 0)) && (
                        <span className="absolute bottom-2 left-2 rounded-full bg-darkroom/88 px-2.5 py-0.5 font-mono text-[9px] font-semibold tracking-[0.16em] text-brass uppercase ring-1 ring-brass/35">
                          Live
                        </span>
                      )}
                    </div>

                    {/* Film frame edge caption */}
                    <div className="mt-2.5 flex items-center justify-between gap-2 px-1">
                      <span className="font-mono text-[10px] tracking-[0.2em] text-ivory/50 uppercase">
                        FRAME {String(shot.index + 1).padStart(2, '0')}A
                      </span>
                      {shot.prompt && (
                        <span className="truncate text-[11px] text-ivory/70">
                          {shot.prompt}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              </Reveal>
            );
          })}
        </div>

        {/* Double-Bezel Bottom Confirmation Dock */}
        <Reveal delayMs={120}>
          <BezelCard
            variant="dark"
            radius="xl"
            className="mt-10"
            innerClassName="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              {Array.from({ length: targetCount }).map((_, slotIdx) => {
                const chosenShotIdx = selectedIndices[slotIdx];
                const filled = chosenShotIdx !== undefined;
                return (
                  <span
                    key={slotIdx}
                    className={`flex h-7 items-center justify-center rounded-full px-3 font-mono text-xs font-medium transition-[background-color,color,box-shadow] duration-300 ease-spring ${
                      filled
                        ? 'bg-coral text-ivory'
                        : 'border border-dashed border-ivory/25 text-ivory/40'
                    }`}
                  >
                    {filled ? (
                      <span className="inline-flex items-center gap-1">
                        <Check size={12} weight="light" />#{slotIdx + 1}
                      </span>
                    ) : (
                      `#${slotIdx + 1}`
                    )}
                  </span>
                );
              })}
            </div>

            <IslandButton
              variant="coral"
              size="lg"
              disabled={!canConfirm}
              onClick={handleConfirm}
              icon={<ArrowUpRight size={17} weight="light" />}
            >
              Open Strip Editor
            </IslandButton>
          </BezelCard>
        </Reveal>
      </div>
    </div>
  );
}
