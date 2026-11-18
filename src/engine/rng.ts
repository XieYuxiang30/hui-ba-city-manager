export interface RNG {
  next(): number;
  nextInt(min: number, max: number): number;
  nextRange(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  shuffle<T>(items: readonly T[]): T[];
  getState(): number;
}

function hashSeed(seed: string | number): number {
  if (typeof seed === 'number') {
    return seed >>> 0;
  }
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

class Mulberry32 implements RNG {
  private state: number;

  constructor(seed: string | number) {
    this.state = hashSeed(seed);
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let value = this.state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }

  nextInt(min: number, max: number): number {
    if (max < min) {
      throw new Error(`RNG.nextInt: max (${max}) 小于 min (${min})`);
    }
    return Math.floor(min + this.next() * (max - min + 1));
  }

  nextRange(min: number, max: number): number {
    if (max < min) {
      throw new Error(`RNG.nextRange: max (${max}) 小于 min (${min})`);
    }
    return min + this.next() * (max - min);
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('RNG.pick: 不能从空数组中取值');
    }
    return items[this.nextInt(0, items.length - 1)];
  }

  shuffle<T>(items: readonly T[]): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = this.nextInt(0, i);
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  getState(): number {
    return this.state;
  }
}

export function createRng(seed: string | number): RNG {
  return new Mulberry32(seed);
}

export function deriveSeed(baseSeed: string | number, suffix: string | number): string {
  return `${String(baseSeed)}:${String(suffix)}`;
}
