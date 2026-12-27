'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

export function JoinRoomForm() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  const handleJoinSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = joinCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length !== 5) {
      setJoinError('Enter a 5-character room code.');
      return;
    }
    setJoinError(null);
    router.push(`/room/${cleaned}`);
  };

  return (
    <div className="w-full sm:max-w-[260px] sm:flex-1">
      <form
        onSubmit={handleJoinSubmit}
        className="flex w-full items-center gap-1.5 rounded-xl border border-line-strong bg-surface p-1.5 transition-colors focus-within:border-accent"
      >
        <label htmlFor="duo-room-code" className="sr-only">
          5-letter Duo room code
        </label>
        <input
          id="duo-room-code"
          type="text"
          value={joinCode}
          onChange={(e) => {
            const next = e.target.value
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, '')
              .slice(0, 5);
            setJoinCode(next);
            if (joinError) setJoinError(null);
          }}
          maxLength={5}
          placeholder="ROOM CODE"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(joinError)}
          aria-describedby={joinError ? 'duo-room-code-error' : undefined}
          className="min-h-[40px] w-full min-w-0 bg-transparent px-3 py-1.5 font-mono text-xs font-semibold tracking-[0.2em] text-ink uppercase placeholder:font-medium placeholder:tracking-[0.14em] placeholder:text-muted focus:outline-none sm:text-sm"
        />
        <button
          type="submit"
          disabled={joinCode.length < 5}
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-lg bg-ink px-4 font-sans text-xs font-semibold text-canvas whitespace-nowrap transition-[transform,opacity] duration-300 ease-spring hover:opacity-90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Join
        </button>
      </form>

      {joinError ? (
        <p
          id="duo-room-code-error"
          className="mt-2 pl-1 font-mono text-xs text-accent-fg"
          role="alert"
        >
          {joinError}
        </p>
      ) : null}
    </div>
  );
}
