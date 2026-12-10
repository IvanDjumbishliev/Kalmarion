import editorial from './overthought.json';
import { normalize } from '../../src/lib/scoring';

const picks: Record<string, Record<string, string>> = editorial;

export function currentAward(question: string, canonical: string, legacy: number) {
  if (legacy !== 100 && picks[question]?.[normalize(canonical)]) return 15;
  if (legacy === 15) return 10;
  if (legacy === 35) return 30;
  return legacy;
}
