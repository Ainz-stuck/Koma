'use client';

import { useState, type ClipboardEvent, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Hash } from '@phosphor-icons/react';

const ROOM_URL_RE = /(?:^|\/)room\/([A-Za-z0-9]{5})(?:[/?#]|$)/i;

/**
 * Extracts a 5-character room code from raw user input or a pasted invite URL.
 */
export function extractRoomCode(raw: string): string {
  const urlMatch = raw.match(ROOM_URL_RE);
  if (urlMatch?.[1]) {
    return urlMatch[1].toUpperCase();
  }
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 5);
}

export function JoinRoomForm() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  const isReady = joinCode.length === 5;

  const updateCode = (raw: string) => {
    setJoinCode(extractRoomCode(raw));
    if (joinError) setJoinError(null);
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData?.getData('text');
    if (!text) return;
    e.preventDefault();
    updateCode(text);
  };

  const handleJoinSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = extractRoomCode(joinCode);
    if (cleaned.length !== 5) {
      setJoinError('Enter a 5-character room code.');
      return;
    }
    setJoinError(null);
    router.push(`/room/${cleaned}`);
  };

  return (
    <div className="w-full sm:max-w-[292px] sm:flex-1">
      <form
        onSubmit={handleJoinSubmit}
        className="group/join flex h-[52px] w-full items-center gap-1.5 rounded-full border border-line-strong bg-surface pl-3 pr-1.5 shadow-[0_1px_2px_rgba(17,17,19,0.04)] transition-[border-color,box-shadow] duration-200 ease-spring hover:border-ink/30 focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/12 sm:pl-4 sm:pr-2 dark:shadow-none"
      >
        <label htmlFor="duo-room-code" className="sr-only">
          5-letter Duo room code
        </label>

        <Hash
          size={15}
          weight="bold"
          aria-hidden="true"
          className="shrink-0 text-muted/80 transition-colors duration-200 group-focus-within/join:text-accent-fg"
        />

        <input
          id="duo-room-code"
          type="text"
          value={joinCode}
          onChange={(e) => updateCode(e.target.value)}
          onPaste={handlePaste}
          placeholder="5-LETTER CODE"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={Boolean(joinError)}
          aria-describedby={joinError ? 'duo-room-code-error' : undefined}
          className="h-full w-full min-w-0 bg-transparent px-1 font-mono text-xs font-semibold tracking-[0.22em] text-ink uppercase placeholder:font-medium placeholder:tracking-[0.12em] placeholder:text-muted/75 focus:outline-none focus-visible:outline-none sm:text-[13px]"
        />

        <button
          type="submit"
          disabled={!isReady}
          className={`group/btn inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 font-sans text-xs font-semibold whitespace-nowrap transition-[background-color,color,border-color,transform,box-shadow] duration-200 ease-spring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 sm:px-4 ${
            isReady
              ? 'cursor-pointer bg-ink text-canvas shadow-sm hover:bg-ink/90 active:scale-[0.97]'
              : 'cursor-not-allowed border border-line bg-subtle text-muted'
          }`}
        >
          <span>Join</span>
          <ArrowRight
            size={13}
            weight="bold"
            aria-hidden="true"
            className={`transition-transform duration-200 ease-spring ${
              isReady ? 'group-hover/btn:translate-x-0.5' : 'opacity-65'
            }`}
          />
        </button>
      </form>

      {joinError ? (
        <p
          id="duo-room-code-error"
          className="mt-2 pl-4 font-mono text-xs text-accent-fg"
          role="alert"
        >
          {joinError}
        </p>
      ) : null}
    </div>
  );
}
