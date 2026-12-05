import type { AnalystId, ChipAllocation } from './types';

/**
 * Mulberry32 deterministic PRNG.
 * Returns a float in [0, 1).
 */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Stateless helper to sample the k-th value (0-indexed) from the seeded stream.
 */
export function seededRandomAt(seed: number, step: number): number {
  const rng = mulberry32(seed);
  let value = 0;
  for (let i = 0; i <= step; i += 1) {
    value = rng();
  }
  return value;
}

/**
 * Draws one chip uniformly at random from the 10 placed chips.
 * Exact probabilities: chips[analyst] / 10.
 */
export function drawChipAnalyst(chips: ChipAllocation, randomUnit: number): AnalystId {
  const clamped = Math.min(Math.max(randomUnit, 0), 1 - Number.EPSILON);
  const slot = Math.floor(clamped * 10);
  if (slot < chips.bull) {
    return 'bull';
  }
  if (slot < chips.bull + chips.bear) {
    return 'bear';
  }
  return 'trend';
}

export function generateRandomSeed(): number {
  return Math.floor(Math.random() * 0xffffffff) >>> 0;
}
