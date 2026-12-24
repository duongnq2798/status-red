/** Short synthesised sounds, and the one switch for all sound. Nothing depends on them. */

export type Cue = 'ring' | 'key' | 'match' | 'decline' | 'success';

const STORAGE_KEY = 'status-red-sound';
const listeners = new Set<() => void>();
let context: AudioContext | null = null;
let on: boolean | null = null;

/** On until switched off, and remembered. */
export function soundIsOn(): boolean {
  if (on === null) {
    try {
      on = localStorage.getItem(STORAGE_KEY) !== 'off';
    } catch {
      on = true;
    }
  }
  return on;
}

export function setSound(next: boolean): void {
  on = next;
  try {
    localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
  } catch {
    // Private windows may refuse; the switch still works for this visit.
  }
  listeners.forEach((tell) => tell());
}

export function onSoundChange(tell: () => void): () => void {
  listeners.add(tell);
  return () => void listeners.delete(tell);
}

/** Browsers allow sound only after the player has clicked or pressed something. Call this from there. */
export function unlockSound(): void {
  if (typeof AudioContext === 'undefined') return;
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume().catch(() => {});
}

function tone(hz: number, seconds: number, volume: number, after = 0): void {
  if (!context) return;
  const start = context.currentTime + after;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = hz;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + seconds);
}

function noise(seconds: number, hz: number, volume: number, after = 0): void {
  if (!context) return;
  const length = Math.ceil(context.sampleRate * seconds);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = hz;
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(context.destination);
  source.start(context.currentTime + after);
}

const CUES: Record<Cue, () => void> = {
  ring() {
    for (const after of [0, 0.85]) {
      for (let i = 0; i < 8; i++) tone(i % 2 ? 587 : 494, 0.07, 0.06, after + i * 0.06);
    }
  },
  key() {
    noise(0.03, 1800, 0.3);
    noise(0.03, 3200, 0.14, 0.09);
  },
  match() {
    noise(0.5, 2600, 0.16);
    noise(0.9, 700, 0.07, 0.25);
  },
  decline() {
    noise(0.35, 420, 0.22);
    tone(196, 0.26, 0.14, 0.06);
    tone(139, 0.55, 0.16, 0.3);
  },
  success() {
    [523, 659, 784, 1047].forEach((hz, i) => tone(hz, 0.5, 0.08, i * 0.11));
  },
};

export function playSound(cue: Cue): void {
  if (soundIsOn() && context?.state === 'running') CUES[cue]();
}
