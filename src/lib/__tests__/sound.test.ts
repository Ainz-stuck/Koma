import { afterEach, describe, expect, it, vi } from 'vitest';

describe('sound Web Audio unlock and mute state', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  function stubAudioBrowser(initialMuted?: string) {
    const store = new Map<string, string>();
    if (initialMuted !== undefined) {
      store.set('koma:muted', initialMuted);
    }

    const dispatched: Event[] = [];
    const resume = vi.fn().mockResolvedValue(undefined);
    const oscStart = vi.fn();
    const oscStop = vi.fn();
    let constructed = 0;

    class MockAudioContext {
      state: AudioContextState = 'suspended';
      currentTime = 0;
      sampleRate = 44100;
      destination = {};
      resume = resume;
      constructor() {
        constructed += 1;
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: {
            setValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
          start: oscStart,
          stop: oscStop,
        };
      }
      createGain() {
        return {
          gain: {
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
        };
      }
    }

    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
      dispatchEvent: (ev: Event) => {
        dispatched.push(ev);
        return true;
      },
      AudioContext: MockAudioContext,
    });

    return {
      store,
      dispatched,
      resume,
      oscStart,
      getConstructed: () => constructed,
    };
  }

  it('persists mute state, dispatches koma:mute-change, and suppresses audio while muted', async () => {
    const env = stubAudioBrowser();
    const sound = await import('@/lib/sound');

    expect(sound.isMuted()).toBe(false);
    expect(sound.toggleMuted()).toBe(true);
    expect(env.store.get('koma:muted')).toBe('1');
    expect(env.dispatched).toHaveLength(1);
    expect(env.dispatched[0].type).toBe('koma:mute-change');

    // While muted, unlockAudio and play helpers must not instantiate AudioContext
    sound.unlockAudio();
    sound.playCountdownTick();
    sound.playReactionChime();
    expect(env.getConstructed()).toBe(0);
    expect(env.oscStart).not.toHaveBeenCalled();
  });

  it('unlocks and resumes a suspended AudioContext when unmuted and synthesizes chimes', async () => {
    const env = stubAudioBrowser('1');
    const sound = await import('@/lib/sound');

    expect(sound.isMuted()).toBe(true);
    expect(sound.toggleMuted()).toBe(false);
    expect(env.store.get('koma:muted')).toBe('0');

    sound.unlockAudio();
    expect(env.getConstructed()).toBe(1);
    expect(env.resume).toHaveBeenCalledTimes(1);

    sound.playReactionChime();
    expect(env.oscStart).toHaveBeenCalledTimes(2);
  });
});
