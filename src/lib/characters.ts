export const CHARACTERS = [
  { name: 'Pip', days: 0, color: '#7ef3c9', form: 'M4 13h8v4h8V9h8V5h16v4h8v8h4v12h-8v4H28v-4h-8v-4h-8v4H4v-4H0V13z', description: 'A tiny lantern-tailed creature.' },
  { name: 'Finley', days: 5, color: '#84dbff', form: 'M2 32V8l14 12L27 8h17l10 12-10 12H27L16 22z', description: 'A swift denizen of the upper currents.' },
  { name: 'Inkwisp', days: 14, color: '#c6a9ff', form: 'M4 18 18 5h20l14 13-9 10v10h-6V26h-6v10h-6V26h-6v12h-6V28z', description: 'A squid that leaves violet trails.' },
  { name: 'Glimmerjaw', days: 30, color: '#e5f695', form: 'M3 10h10v7h7L29 7h15l10 9-9 5h-8l9 5h8l-10 8H28l-8-10h-7v6H3z', description: 'A patient hunter with a luminous grin.' },
  { name: 'Voidfin', days: 45, color: '#a4abff', form: 'M1 22 17 10h10l10-8 17 19-17 13-10-7H17L1 34z', description: 'A broad ray that glides through the midnight sea.' },
  { name: 'Prism', days: 60, color: '#f5afff', form: 'M6 20 17 7h18l15 13-15 14H17zM19 11 11 20l8 9h15l11-9-11-9z', description: 'A transparent drifter that bends light.' },
  { name: 'Relic', days: 75, color: '#ffcb8a', form: 'M4 25 8 12l8-6h23l12 9v11l-9 8H16l-7-5z', description: 'An ancient shell creature with a slow, steady pulse.' },
  { name: 'Snapclaw', days: 100, color: '#ff9c9c', form: 'M2 5h6v9h8v8h8v-6h12v6h6v-8h8V5h6v15h-9v8h-7v9h-5v-6H23v6h-5v-9h-7v-8H2z', description: 'A trench crab with oversized claws.' },
  { name: 'Abysswyrm', days: 150, color: '#ffd66b', form: 'M1 31h9l9-10h10l8-17h11l7 7-5 9H40L31 34H18l-7 5H1z', description: 'A ribbon-like creature from the deepest currents.' },
] as const;

export function unlockedCharacter(name: string, longest: number) {
  return CHARACTERS.find((character) => character.name === name && character.days <= longest) ?? CHARACTERS[0];
}

export function streakLengths(days: string[], today: string) {
  let longest = 0;
  let length = 0;
  let previous = 0;
  for (const day of [...new Set(days)].sort()) {
    const current = Date.parse(day);
    length = previous + 86_400_000 === current ? length + 1 : 1;
    longest = Math.max(longest, length);
    previous = current;
  }
  return { longest, streak: Date.parse(today) - previous <= 86_400_000 ? length : 0 };
}
