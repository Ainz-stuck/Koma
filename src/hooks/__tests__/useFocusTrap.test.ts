import { describe, expect, it, vi } from 'vitest';
import {
  getFocusableElements,
  handleFocusTrapKeyDown,
} from '@/hooks/useFocusTrap';

function createMockFocusable(
  id: string,
  opts?: { disabled?: boolean; ariaHidden?: boolean; visible?: boolean }
) {
  const focus = vi.fn();
  return {
    id,
    focus,
    offsetParent: opts?.visible === false ? null : ({} as Element),
    hasAttribute: (name: string) => name === 'disabled' && Boolean(opts?.disabled),
    getAttribute: (name: string) =>
      name === 'aria-hidden' && opts?.ariaHidden ? 'true' : null,
  } as unknown as HTMLElement & { focus: ReturnType<typeof vi.fn> };
}

function createMockContainer(elements: HTMLElement[]) {
  const focus = vi.fn();
  const set = new Set<Element>(elements);
  return {
    focus,
    querySelectorAll: () => elements,
    contains: (node: Node | null) => Boolean(node && set.has(node as Element)),
  } as unknown as HTMLElement & { focus: ReturnType<typeof vi.fn> };
}

describe('useFocusTrap helpers', () => {
  it('filters out disabled, aria-hidden, and hidden elements', () => {
    const ok = createMockFocusable('ok');
    const disabled = createMockFocusable('disabled', { disabled: true });
    const hiddenAria = createMockFocusable('aria', { ariaHidden: true });
    const hiddenDom = createMockFocusable('dom', { visible: false });
    const container = createMockContainer([ok, disabled, hiddenAria, hiddenDom]);

    expect(getFocusableElements(container)).toEqual([ok]);
  });

  it('wraps Tab from last to first and Shift+Tab from first to last', () => {
    const first = createMockFocusable('first');
    const last = createMockFocusable('last');
    const container = createMockContainer([first, last]);

    const preventTab = vi.fn();
    handleFocusTrapKeyDown(
      { key: 'Tab', shiftKey: false, preventDefault: preventTab },
      container,
      last
    );
    expect(preventTab).toHaveBeenCalledTimes(1);
    expect(first.focus).toHaveBeenCalledTimes(1);

    const preventShiftTab = vi.fn();
    handleFocusTrapKeyDown(
      { key: 'Tab', shiftKey: true, preventDefault: preventShiftTab },
      container,
      first
    );
    expect(preventShiftTab).toHaveBeenCalledTimes(1);
    expect(last.focus).toHaveBeenCalledTimes(1);
  });

  it('calls onEscape on Escape and focuses container when no focusable children exist', () => {
    const container = createMockContainer([]);
    const onEscape = vi.fn();
    const preventEsc = vi.fn();
    handleFocusTrapKeyDown(
      { key: 'Escape', shiftKey: false, preventDefault: preventEsc },
      container,
      null,
      onEscape
    );
    expect(preventEsc).toHaveBeenCalledTimes(1);
    expect(onEscape).toHaveBeenCalledTimes(1);

    const preventTab = vi.fn();
    handleFocusTrapKeyDown(
      { key: 'Tab', shiftKey: false, preventDefault: preventTab },
      container,
      null
    );
    expect(preventTab).toHaveBeenCalledTimes(1);
    expect(container.focus).toHaveBeenCalledTimes(1);
  });
});
