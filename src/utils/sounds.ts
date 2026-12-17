type SoundName = 'mover' | 'captura' | 'empezar' | 'fin' | 'jaque' | 'error';

const AUDIO_FILES: Partial<Record<SoundName, string>> = {
  mover: './assets/sounds/mover.mp3',
  captura: './assets/sounds/capturar.mp3',
  empezar: './assets/sounds/empezar.mp3',
  fin: './assets/sounds/fin.mp3',
};

const audioCache: Partial<Record<SoundName, HTMLAudioElement>> = {};
let audioCtx: AudioContext | null = null;
let soundMuted = false;

export function setSoundMuted(muted: boolean): void {
  soundMuted = muted;
}

export function isSoundMuted(): boolean {
  return soundMuted;
}

function playSynthTone(freq: number, durationSec: number, type: OscillatorType = 'sine', gainVal = 0.08): void {
  if (typeof window === 'undefined') return;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  try {
    if (!audioCtx) audioCtx = new Ctx();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + durationSec);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + durationSec);
  } catch {
    // Ignore autoplay errors before first gesture
  }
}

export function playGameSound(name: SoundName): void {
  if (soundMuted || typeof window === 'undefined') return;
  const src = AUDIO_FILES[name];
  if (src) {
    try {
      if (!audioCache[name]) {
        audioCache[name] = new Audio(src);
      }
      const el = audioCache[name]!;
      el.currentTime = 0;
      el.play().catch(() => {});
      return;
    } catch {
      // Fall back to synthesized tone
    }
  }

  if (name === 'jaque') {
    playSynthTone(620, 0.16, 'triangle', 0.09);
  } else if (name === 'error') {
    playSynthTone(210, 0.18, 'sawtooth', 0.07);
  }
}
