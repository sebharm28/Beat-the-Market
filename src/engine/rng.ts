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

export interface DrawnChipResult {
  /** Global chip slot in 0..9 across Bull, then Bear, then Trend. */
  slot: number;
  analyst: AnalystId;
  /** 0-indexed chip position within the chosen analyst's stack. */
  analystChipIndex: number;
}

/**
 * Draws one chip uniformly at random from the 10 placed chips.
 * Exact probabilities: chips[analyst] / 10.
 */
export function drawChipSlot(chips: ChipAllocation, randomUnit: number): DrawnChipResult {
  const clamped = Math.min(Math.max(randomUnit, 0), 1 - Number.EPSILON);
  const slot = Math.floor(clamped * 10);
  if (slot < chips.bull) {
    return { slot, analyst: 'bull', analystChipIndex: slot };
  }
  if (slot < chips.bull + chips.bear) {
    return { slot, analyst: 'bear', analystChipIndex: slot - chips.bull };
  }
  return { slot, analyst: 'trend', analystChipIndex: slot - chips.bull - chips.bear };
}

/**
 * Draws one chip uniformly at random from the 10 placed chips and returns its analyst.
 */
export function drawChipAnalyst(chips: ChipAllocation, randomUnit: number): AnalystId {
  return drawChipSlot(chips, randomUnit).analyst;
}

export function generateRandomSeed(): number {
  return Math.floor(Math.random() * 0xffffffff) >>> 0;
}
