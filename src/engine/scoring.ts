import {
  ANALYST_IDS,
  type AllocationMode,
  type AnalystNumericMap,
  type ChipAllocation,
  type MarketMove,
} from './types';

export const TOTAL_CHIPS = 10;
export const TENTHS_PER_UNIT = 10;

export function emptyChips(): ChipAllocation {
  return { bull: 0, bear: 0, trend: 0 };
}

export function emptyAnalystMap(): AnalystNumericMap {
  return { bull: 0, bear: 0, trend: 0 };
}

export function sumChips(chips: ChipAllocation): number {
  return chips.bull + chips.bear + chips.trend;
}

export function validateChips(
  chips: ChipAllocation,
  mode: AllocationMode,
): { valid: boolean; error?: string } {
  for (const id of ANALYST_IDS) {
    const val = chips[id];
    if (!Number.isInteger(val) || val < 0) {
      return { valid: false, error: 'Chip counts must be non-negative integers.' };
    }
  }

  const total = sumChips(chips);
  if (total !== TOTAL_CHIPS) {
    return {
      valid: false,
      error: `Place exactly ${TOTAL_CHIPS} chips (currently ${total}).`,
    };
  }

  if (mode === 'all-in') {
    const nonZero = ANALYST_IDS.filter((id) => chips[id] > 0);
    if (nonZero.length !== 1) {
      return {
        valid: false,
        error: 'In Round 1 ("All In"), all 10 chips must be placed on a single analyst.',
      };
    }
  }

  return { valid: true };
}

/**
 * Analyst loss in exact tenths: 10 if wrong (1.0), 0 if right (0.0).
 */
export function computeAnalystLossesTenths(
  predictions: Record<'bull' | 'bear' | 'trend', MarketMove>,
  marketMove: MarketMove,
): AnalystNumericMap {
  return {
    bull: predictions.bull === marketMove ? 0 : TENTHS_PER_UNIT,
    bear: predictions.bear === marketMove ? 0 : TENTHS_PER_UNIT,
    trend: predictions.trend === marketMove ? 0 : TENTHS_PER_UNIT,
  };
}

/**
 * Expected team loss in exact tenths: sum_i (chips_i / 10) * loss_i = sum over wrong analysts of chips_i.
 */
export function computeTeamLossTenths(
  chips: ChipAllocation,
  analystLossesTenths: AnalystNumericMap,
): number {
  let loss = 0;
  for (const id of ANALYST_IDS) {
    if (analystLossesTenths[id] > 0) {
      loss += chips[id];
    }
  }
  return loss;
}

export function computeBestAnalystLossTenths(cumAnalystLossesTenths: AnalystNumericMap): number {
  return Math.min(
    cumAnalystLossesTenths.bull,
    cumAnalystLossesTenths.bear,
    cumAnalystLossesTenths.trend,
  );
}

export function computeRegretTenths(
  cumTeamLossTenths: number,
  cumAnalystLossesTenths: AnalystNumericMap,
): number {
  return cumTeamLossTenths - computeBestAnalystLossTenths(cumAnalystLossesTenths);
}

export function formatTenths(tenths: number): string {
  if (tenths === 0) {
    return '0.0';
  }
  return (tenths / TENTHS_PER_UNIT).toFixed(1);
}

export function formatFloat(value: number, decimals = 2): string {
  if (Math.abs(value) < 1e-12) {
    return (0).toFixed(decimals);
  }
  return value.toFixed(decimals);
}

const FREE_SPLITS_CACHE: ChipAllocation[] = (() => {
  const splits: ChipAllocation[] = [];
  for (let bull = 0; bull <= TOTAL_CHIPS; bull += 1) {
    for (let bear = 0; bear <= TOTAL_CHIPS - bull; bear += 1) {
      splits.push({ bull, bear, trend: TOTAL_CHIPS - bull - bear });
    }
  }
  return splits;
})();

const ALL_IN_SPLITS_CACHE: ChipAllocation[] = [
  { bull: 10, bear: 0, trend: 0 },
  { bull: 0, bear: 10, trend: 0 },
  { bull: 0, bear: 0, trend: 10 },
];

export function allChipSplits(mode: AllocationMode): readonly ChipAllocation[] {
  return mode === 'all-in' ? ALL_IN_SPLITS_CACHE : FREE_SPLITS_CACHE;
}
