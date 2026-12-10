export const metresPerPoint = 10;
export const maximumDepth = 7000;
export const metres = new Intl.NumberFormat('en');

export const milestones = [
  { depth: 200, label: 'Twilight zone' },
  { depth: 332, label: 'Record scuba descent · 332.35 m' },
  { depth: 1000, label: 'Midnight zone' },
  { depth: 2000, label: 'Deep-water coral habitat' },
  { depth: 3800, label: 'Titanic wreck · approx.' },
  { depth: 4000, label: 'Abyssal zone' },
  { depth: 6000, label: 'Hadal zone' },
  { depth: 7000, label: 'AbyssIQ dive limit' },
];

export function oceanZone(depth: number) {
  if (depth >= 6000) return 'Hadal';
  if (depth >= 4000) return 'Abyssal';
  if (depth >= 1000) return 'Midnight';
  if (depth >= 200) return 'Twilight';
  return 'Sunlit';
}

export type Descent = { from: number; to: number; start: number; duration: number };

export function depthAt({ from, to, start, duration }: Descent, now: number) {
  if (duration <= 0) return to;
  const fraction = Math.max(0, Math.min(1, (now - start) / duration));
  const eased = fraction * fraction * (3 - 2 * fraction);
  return from + (to - from) * eased;
}
