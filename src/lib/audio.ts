export interface AudioSettings {
  muted: boolean;
  master: number;
  music: number;
  effects: number;
}

export const defaultAudio: AudioSettings = { muted: false, master: 0.6, music: 0.3, effects: 0.6 };
let context: AudioContext | undefined;
let ambiance: GainNode | undefined;
let effects: GainNode | undefined;
let noiseBuffer: AudioBuffer | undefined;
const activeVoices: OscillatorNode[] = [];

function makeNoise(audio: AudioContext) {
  const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
  const samples = buffer.getChannelData(0);
  const fade = audio.sampleRate * .04;
  for (let i = 0; i < samples.length; i++) {
    const edge = Math.min(1, i / fade, (samples.length - i - 1) / fade);
    samples[i] = (Math.random() * 2 - 1) * Math.max(0, edge);
  }
  return buffer;
}

function startNoiseLayer(audio: AudioContext, target: AudioNode, frequency: number, bandwidth: number, level: number, speed: number) {
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const volume = audio.createGain();
  const pulse = audio.createOscillator();
  const depth = audio.createGain();
  source.buffer = noiseBuffer ?? null;
  source.loop = true;
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = Math.max(.25, frequency / bandwidth);
  volume.gain.value = level;
  pulse.frequency.value = speed;
  depth.gain.value = level * .23;
  pulse.connect(depth);
  depth.connect(volume.gain);
  source.connect(filter);
  filter.connect(volume);
  volume.connect(target);
  source.start();
  pulse.start();
}

function initializeAudio() {
  if (!('AudioContext' in window)) return;
  context = new AudioContext();
  ambiance = context.createGain();
  effects = context.createGain();
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -24;
  limiter.knee.value = 16;
  limiter.ratio.value = 8;
  limiter.attack.value = .004;
  limiter.release.value = .18;
  ambiance.gain.value = 0;
  effects.gain.value = 0;
  ambiance.connect(limiter);
  effects.connect(limiter);
  limiter.connect(context.destination);

  noiseBuffer = makeNoise(context);
  const current = context.createOscillator();
  const currentFilter = context.createBiquadFilter();
  const currentGain = context.createGain();
  current.type = 'triangle';
  current.frequency.value = 46;
  current.detune.value = -4;
  currentFilter.type = 'lowpass';
  currentFilter.frequency.value = 118;
  currentGain.gain.value = .24;
  current.connect(currentFilter);
  currentFilter.connect(currentGain);
  currentGain.connect(ambiance);
  current.start();

  // Filtered, gently pulsing noise gives the ambience depth without a constant tonal drone.
  startNoiseLayer(context, ambiance, 185, 240, .13, .075);
  startNoiseLayer(context, ambiance, 760, 420, .055, .11);
}

export function prepareAudio(settings: AudioSettings) {
  if (typeof window === 'undefined') return;
  if (!context) initializeAudio();
  if (!context) return;
  void context.resume().catch(() => undefined);
  applyAudio(settings);
}

export function applyAudio(settings: AudioSettings) {
  if (!context) return;
  const now = context.currentTime;
  const enabled = settings.muted ? 0 : 1;
  ambiance?.gain.setTargetAtTime(enabled * settings.master * settings.music * .11, now, .24);
  effects?.gain.setTargetAtTime(enabled * Math.min(1, settings.master * settings.effects * 1.4), now, .035);
}

const pitches = {
  start: [261, 392], submit: [330], reject: [247, 185], descent: [196],
  wrong: [230, 160], surface: [349], overthought: [440, 349, 330], drift: [330, 392],
  twilight: [392, 494, 587], abyssal: [220, 330, 415, 523],
  uncharted: [392, 494, 587, 784], warning: [740, 622],
  unlock: [330, 415, 494, 659], partyTurn: [460, 615], pressureLoss: [290, 196, 146],
  partyEnd: [261, 330, 392, 523],
} as const;

export const rarityCue = {
  0: 'wrong', 10: 'surface', 15: 'overthought', 30: 'drift', 35: 'drift', 60: 'twilight', 85: 'abyssal', 100: 'uncharted',
} as const;

function tone(pitch: number, start: number, duration: number, level: number, type: OscillatorType = 'sine', endPitch?: number) {
  if (!context || !effects) return;
  while (activeVoices.length >= 16) activeVoices.shift()?.stop();
  const audio = context;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(pitch, start);
  if (endPitch) oscillator.frequency.exponentialRampToValueAtTime(endPitch, start + duration);
  gain.gain.setValueAtTime(.0001, start);
  gain.gain.linearRampToValueAtTime(level, start + Math.min(.035, duration * .2));
  gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(effects);
  oscillator.onended = () => {
    const index = activeVoices.indexOf(oscillator);
    if (index >= 0) activeVoices.splice(index, 1);
    oscillator.disconnect();
    gain.disconnect();
  };
  activeVoices.push(oscillator);
  oscillator.start(start);
  oscillator.stop(start + duration + .01);
}

function descentSound(audio: AudioContext) {
  const start = audio.currentTime;
  tone(190, start, .46, .065, 'triangle', 82);
  tone(430, start + .08, .27, .018, 'sine', 235);
}

function unchartedSound(audio: AudioContext) {
  const start = audio.currentTime;
  // A warm three-note ascent with a quiet high chime; short enough to leave the next turn snappy.
  for (const [index, pitch] of [392, 494, 587, 784].entries()) {
    const delay = index * .085;
    tone(pitch, start + delay, index === 3 ? .62 : .42, index === 3 ? .035 : .055, 'sine');
    if (index < 3) tone(pitch * 2, start + delay, .22, .012, 'sine');
  }
}

export function cue(event: keyof typeof pitches, settings: AudioSettings) {
  if (!context || !effects || settings.muted || !settings.effects || !settings.master) return;
  const audio = context;
  if (event === 'descent') { descentSound(audio); return; }
  if (event === 'uncharted') { unchartedSound(audio); return; }
  const duration = event === 'warning' ? .15 : event === 'abyssal' || event === 'partyEnd' ? .38 : .29;
  const level = event === 'warning' ? .055 : event === 'reject' || event === 'wrong' || event === 'pressureLoss' ? .065 : .085;
  for (const [index, pitch] of pitches[event].entries()) {
    const start = audio.currentTime + (event === 'warning' ? .11 : .095) * index;
    tone(pitch, start, duration, level, event === 'reject' || event === 'wrong' ? 'triangle' : 'sine');
  }
}
