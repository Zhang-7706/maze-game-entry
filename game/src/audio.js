// audio.js — tiny WebAudio synth for Lantern Labyrinth. No audio files:
// every sound is a few oscillators scheduled on the fly, created lazily on
// the first user gesture so the browser's autoplay rules are satisfied.

let context = null;
let master = null;
let muted = false;

function ensureContext() {
  if (!context) {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    context = new AudioCtor();
    // A gentle compressor keeps stacked gem/key/fanfare tones from clipping.
    master = context.createDynamicsCompressor();
    master.threshold.value = -18;
    master.connect(context.destination);
  }
  if (context.state === "suspended") context.resume();
  return context;
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}

/** One enveloped tone; `slideTo` bends the pitch for whooshes and alarms. */
function tone(freq, { type = "sine", seconds = 0.15, volume = 0.16, delay = 0, slideTo = null } = {}) {
  if (muted) return;
  const ctx = ensureContext();
  if (!ctx) return;
  const startAt = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, startAt + seconds);
  gain.gain.setValueAtTime(0, startAt);
  gain.gain.linearRampToValueAtTime(volume, startAt + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + seconds);
  osc.connect(gain).connect(master || ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + seconds + 0.05);
}

export function soundStep() {
  tone(190 + Math.random() * 40, { type: "triangle", seconds: 0.06, volume: 0.045 });
}

export function soundBump() {
  tone(95, { type: "square", seconds: 0.09, volume: 0.07, slideTo: 70 });
}

export function soundGem(combo = 0) {
  const base = 880 * Math.pow(1.0595, Math.min(combo, 8));
  tone(base, { type: "sine", seconds: 0.16, volume: 0.14 });
  tone(base * 1.5, { type: "sine", seconds: 0.22, volume: 0.1, delay: 0.05 });
}

export function soundKey() {
  [660, 880, 1320].forEach((freq, i) =>
    tone(freq, { type: "triangle", seconds: 0.2, volume: 0.15, delay: i * 0.09 }));
}

export function soundUnlock() {
  tone(392, { type: "triangle", seconds: 0.3, volume: 0.16 });
  tone(587, { type: "triangle", seconds: 0.42, volume: 0.16, delay: 0.12 });
  tone(784, { type: "sine", seconds: 0.55, volume: 0.13, delay: 0.24 });
}

export function soundHurt() {
  tone(320, { type: "sawtooth", seconds: 0.32, volume: 0.13, slideTo: 110 });
  tone(160, { type: "square", seconds: 0.3, volume: 0.08, delay: 0.04, slideTo: 80 });
}

export function soundClick() {
  tone(620, { type: "triangle", seconds: 0.07, volume: 0.1 });
}

export function soundLevelClear() {
  [523, 659, 784, 1047].forEach((freq, i) =>
    tone(freq, { type: "triangle", seconds: 0.34, volume: 0.15, delay: i * 0.11 }));
}

export function soundVictory() {
  [523, 659, 784, 1047, 784, 1047, 1319].forEach((freq, i) =>
    tone(freq, { type: "triangle", seconds: 0.42, volume: 0.16, delay: i * 0.15 }));
}

export function soundGameOver() {
  [392, 330, 262, 196].forEach((freq, i) =>
    tone(freq, { type: "triangle", seconds: 0.45, volume: 0.15, delay: i * 0.2 }));
}
