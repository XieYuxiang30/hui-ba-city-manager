import type { City } from './types';

export interface EasterEggFlags {
  isHome: boolean;
  devilActive: boolean;
  rivalryWin: boolean;
  homeStreak: number;
  goalComplete: boolean;
}

const PRIORITY = ['goalComplete', 'rivalryWin', 'devilActive', 'homeStreak'] as const;

export function selectEasterEgg(city: City, flags: EasterEggFlags): string | null {
  const eggs = city.cultureEasterEggs ?? [];
  for (const condition of PRIORITY) {
    if (!flags[condition]) {
      continue;
    }
    const egg = eggs.find((item) => item.condition === condition);
    if (egg) {
      return egg.text;
    }
  }
  return null;
}
