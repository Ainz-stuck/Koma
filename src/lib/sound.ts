const MUTE_STORAGE_KEY = 'koma:muted';

let audioCtx: AudioContext | null = null;
let mutedFallback = false;
let noiseBufferCache: AudioBuffer | null = null;

export function isMuted(): boolean {
  if (typeof window === 'undefined') return mutedFallback;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return mutedFallback;
  }
}

export function setMuted(muted: boolean): void {
  mutedFallback = Boolean(muted);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, mutedFallback ? '1' : '0');
    window.dispatchEvent(
      new CustomEvent('koma:mute-change', { detail: { muted: mutedFallback } })
    );
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function toggleMuted(): boolean {
  const next = !isMuted();
  setMuted(next);
  return next;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined' || isMuted()) return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Unlocks or resumes the shared AudioContext inside a direct user gesture so
 * later async events (e.g. Duo Socket.IO countdowns) are not silenced by autoplay policies.
 */
export function unlockAudio(): void {
  void getAudioContext();
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBufferCache && noiseBufferCache.sampleRate === ctx.sampleRate) {
    return noiseBufferCache;
  }
  const length = Math.floor(ctx.sampleRate * 0.25);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBufferCache = buffer;
  return buffer;
}

/**
 * Tactile analog countdown beep. Final tick (1) chimes brighter an octave-fifth higher.
 */
export function playCountdownTick(finalTick = false): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = finalTick ? 'triangle' : 'sine';
    const baseFreq = finalTick ? 987.77 : 659.25; // B5 vs E5
    osc.frequency.setValueAtTime(baseFreq, now);
    if (finalTick) {
      osc.frequency.exponentialRampToValueAtTime(1174.66, now + 0.06); // bright chirp to D6
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(finalTick ? 0.16 : 0.11, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (finalTick ? 0.19 : 0.11));

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (finalTick ? 0.21 : 0.13));
  } catch {
    // Audio playback is best-effort
  }
}

/**
 * Mechanical 35mm SLR shutter snap: mirror slap thump + crisp dual-curtain noise clicks.
 */
export function playShutter(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const noiseBuf = getNoiseBuffer(ctx);

    // 1. First shutter curtain click (sharp bandpass noise burst)
    const click1 = ctx.createBufferSource();
    click1.buffer = noiseBuf;
    const bp1 = ctx.createBiquadFilter();
    bp1.type = 'bandpass';
    bp1.frequency.setValueAtTime(2400, now);
    bp1.Q.setValueAtTime(1.4, now);
    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.0001, now);
    g1.gain.linearRampToValueAtTime(0.32, now + 0.003);
    g1.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
    click1.connect(bp1);
    bp1.connect(g1);
    g1.connect(ctx.destination);
    click1.start(now);
    click1.stop(now + 0.045);

    // 2. Mirror slap low mechanical body thump
    const thump = ctx.createOscillator();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(170, now);
    thump.frequency.exponentialRampToValueAtTime(48, now + 0.065);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.24, now);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    thump.connect(tg);
    tg.connect(ctx.destination);
    thump.start(now);
    thump.stop(now + 0.08);

    // 3. Second shutter curtain snap ~45ms later
    const t2 = now + 0.048;
    const click2 = ctx.createBufferSource();
    click2.buffer = noiseBuf;
    const bp2 = ctx.createBiquadFilter();
    bp2.type = 'highpass';
    bp2.frequency.setValueAtTime(1800, t2);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, t2);
    g2.gain.linearRampToValueAtTime(0.2, t2 + 0.002);
    g2.gain.exponentialRampToValueAtTime(0.0001, t2 + 0.032);
    click2.connect(bp2);
    bp2.connect(g2);
    g2.connect(ctx.destination);
    click2.start(t2);
    click2.stop(t2 + 0.04);
  } catch {
    // Audio playback is best-effort
  }
}

/**
 * Warm analog photo-strip drop / delivery pop.
 */
export function playPhotoDrop(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const notes = [392.0, 523.25]; // G4 -> C5 warm pop
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.92, start);
      osc.frequency.exponentialRampToValueAtTime(freq, start + 0.025);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  } catch {
    // Audio playback is best-effort
  }
}

/**
 * Light sparkling chime when a floating reaction arrives in Duo mode.
 */
export function playReactionChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const freqs = [880, 1318.51]; // A5 + E6 gentle shimmer
    freqs.forEach((freq, idx) => {
      const start = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.075, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  } catch {
    // Audio playback is best-effort
  }
}
