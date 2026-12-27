'use client';

import { useEffect } from 'react';
import { KomaEmblem } from '@/components/brand/KomaLogo';
import {
  BezelCard,
  Eyebrow,
  IslandButton,
  IslandLink,
} from '@/components/ui/StudioPrimitives';

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[koma] Route error boundary caught:', error);
  }, [error]);

  return (
    <div className="flex min-h-[100dvh] items-center justify-center px-4 pt-[calc(6rem+env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <BezelCard
        variant="light"
        radius="2xl"
        className="w-full max-w-md"
        innerClassName="flex flex-col items-center gap-5 px-8 py-10 text-center"
      >
        <KomaEmblem size={44} />
        <div className="space-y-2">
          <Eyebrow>Studio Interrupted</Eyebrow>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">
            Something went wrong
          </h1>
          <p className="text-sm leading-relaxed text-muted">
            An unexpected error paused this session. Your saved strips in Film
            Roll are safe in this browser.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <IslandButton type="button" variant="coral" size="md" onClick={reset}>
            Try again
          </IslandButton>
          <IslandLink href="/" variant="light" size="md">
            Back to Studio
          </IslandLink>
        </div>
      </BezelCard>
    </div>
  );
}
