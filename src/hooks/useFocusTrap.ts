'use client';

import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) =>
      !el.hasAttribute('disabled') &&
      el.getAttribute('aria-hidden') !== 'true' &&
      el.offsetParent !== null
  );
}

/**
 * Pure keydown handler for dialog focus trapping; exported for direct unit testing.
 */
export function handleFocusTrapKeyDown(
  e: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'preventDefault'>,
  container: HTMLElement,
  activeElement: Element | null,
  onEscape?: () => void
): void {
  if (e.key === 'Escape') {
    if (onEscape) {
      e.preventDefault();
      onEscape();
    }
    return;
  }

  if (e.key !== 'Tab') return;

  const focusables = getFocusableElements(container);
  if (focusables.length === 0) {
    e.preventDefault();
    container.focus();
    return;
  }

  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const current = activeElement as HTMLElement | null;

  if (e.shiftKey) {
    if (!current || current === first || !container.contains(current)) {
      e.preventDefault();
      last.focus();
    }
  } else if (!current || current === last || !container.contains(current)) {
    e.preventDefault();
    first.focus();
  }
}

/**
 * Traps keyboard focus inside `containerRef` while `active` is true, handles
 * Escape dismissal, and restores focus to the trigger element on close.
 */
export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
  options?: {
    onEscape?: () => void;
    initialFocusRef?: RefObject<HTMLElement | null>;
    returnFocusRef?: RefObject<HTMLElement | null>;
  }
): void {
  const onEscapeRef = useRef(options?.onEscape);
  onEscapeRef.current = options?.onEscape;
  const initialFocusRef = options?.initialFocusRef;
  const returnFocusRef = options?.returnFocusRef;

  useEffect(() => {
    if (!active) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const raf = window.requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container) return;
      const target =
        initialFocusRef?.current ??
        getFocusableElements(container)[0] ??
        container;
      target.focus({ preventScroll: true });
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      const container = containerRef.current;
      if (!container) return;
      handleFocusTrapKeyDown(
        e,
        container,
        document.activeElement,
        onEscapeRef.current
      );
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('keydown', handleKeyDown);
      const returnTarget = returnFocusRef?.current ?? previouslyFocused;
      if (returnTarget && returnTarget.isConnected) {
        returnTarget.focus({ preventScroll: true });
      }
    };
  }, [active, containerRef, initialFocusRef, returnFocusRef]);
}
