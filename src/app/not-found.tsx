import { KomaEmblem } from '@/components/brand/KomaLogo';
import { BezelCard, Eyebrow, IslandLink } from '@/components/ui/StudioPrimitives';

export default function NotFound() {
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
          <Eyebrow>404 · Frame Missing</Eyebrow>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">
            Page not found
          </h1>
          <p className="text-sm leading-relaxed text-muted">
            That booth room or link does not exist. Head back to Koma Studio to
            start a fresh Solo or Duo session.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <IslandLink href="/" variant="coral" size="md">
            Back to Studio
          </IslandLink>
          <IslandLink href="/solo" variant="light" size="md">
            Open Solo Booth
          </IslandLink>
        </div>
      </BezelCard>
    </div>
  );
}
