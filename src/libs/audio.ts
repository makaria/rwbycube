let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let noiseBufferCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (audioCtx && (!(audioCtx instanceof Ctor) || audioCtx.state === "closed")) {
    audioCtx = null;
    noiseBuffer = null;
    noiseBufferCtx = null;
  }
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  const state = audioCtx.state as string;
  if (state === "suspended" || state === "interrupted") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBufferCtx === ctx) {
    return noiseBuffer;
  }
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.04));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  noiseBufferCtx = ctx;
  return buffer;
}

export function vibrate(ms: number): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    navigator.vibrate(ms);
  }
}

/**
 * Synthesizes a layered, velocity-scaled speedcube click (bandpass plastic clack +
 * hollow cubie thud) with subtle pitch jitter via Web Audio.
 */
export function playTurnClick(intensity = 0.6): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const clamped = Math.max(0.15, Math.min(1, Number.isFinite(intensity) ? intensity : 0.6));
  const jitter = 0.94 + Math.random() * 0.12;

  // Layer 1: crisp bandpass-filtered noise burst for plastic friction clack
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime((1700 + clamped * 1000) * jitter, now);
  filter.Q.setValueAtTime(2.2, now);
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.07 + 0.08 * clamped, now + 0.002);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noise.start(now);
  noise.stop(now + 0.035);

  // Layer 2: short hollow cubie body thud
  const osc = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(310 * jitter, now);
  osc.frequency.exponentialRampToValueAtTime(110 * jitter, now + 0.032);
  bodyGain.gain.setValueAtTime(0.0001, now);
  bodyGain.gain.exponentialRampToValueAtTime(0.05 + 0.05 * clamped, now + 0.003);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
  osc.connect(bodyGain);
  bodyGain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.042);
}

/**
 * Plays a short 3-note solve celebration chime via Web Audio.
 */
export function playSolvedChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const notes = [523.25, 659.25, 783.99];
  notes.forEach((freq, i) => {
    const start = ctx.currentTime + i * 0.07;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.12, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.25);
  });
}
