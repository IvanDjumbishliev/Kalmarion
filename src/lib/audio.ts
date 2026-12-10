export interface AudioSettings {
  muted: boolean;
  master: number;
  music: number;
  effects: number;
}

export const defaultAudio: AudioSettings = { muted: false, master: 0.6, music: 0.3, effects: 0.6 };
let context: AudioContext | undefined;
let ambiance: GainNode | undefined;

export function prepareAudio(settings: AudioSettings) {
  if (!('AudioContext' in window)) return;
  if (!context) {
    context = new AudioContext();
    ambiance = context.createGain();
    ambiance.gain.value = 0;
    ambiance.connect(context.destination);
    for (const frequency of [43.65, 65.4, 87.3]) {
      const oscillator = context.createOscillator();
      oscillator.frequency.value = frequency;
      oscillator.connect(ambiance);
      oscillator.start();
    }
  }
  void context.resume().catch(() => undefined);
  applyAudio(settings);
}

export function applyAudio(settings: AudioSettings) {
  if (context && ambiance) {
    ambiance.gain.setTargetAtTime(settings.muted ? 0 : settings.master * settings.music * 0.025, context.currentTime, 0.2);
  }
}

export function cue(event: 'start' | 'submit' | 'wrong' | 'correct' | 'abyssal' | 'uncharted' | 'warning', settings: AudioSettings) {
  if (!context || settings.muted || !settings.effects) return;
  const audio = context;
  const pitches = {
    start: [261, 392], submit: [330], wrong: [230, 160], correct: [330, 494],
    abyssal: [233, 349, 523], uncharted: [392, 523, 659, 784], warning: [587],
  }[event];
  for (const [index, pitch] of pitches.entries()) {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const start = audio.currentTime + 0.085 * index;
    oscillator.frequency.value = pitch;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(settings.master * settings.effects * 0.14, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.33);
  }
}
