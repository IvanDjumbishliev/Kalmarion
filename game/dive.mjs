export const maxDepth = 7000;
export const metresPerPoint = 10;

export function rarityLabel(points) {
  if (points === 0) return 'Unrecognized';
  if (points === 100) return 'Hidden gem';
  if (points >= 85) return 'Deep cut';
  if (points >= 60) return 'Rare';
  if (points >= 40) return 'Uncommon';
  return 'Familiar';
}

export function depthZone(depth) {
  if (depth >= 6000) return 'Trench';
  if (depth >= 4000) return 'Abyss';
  if (depth >= 1000) return 'Midnight zone';
  if (depth >= 200) return 'Twilight zone';
  return 'Sunlit waters';
}
