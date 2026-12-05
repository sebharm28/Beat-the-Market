import { generateRandomSeed, mulberry32 } from './rng';
import type { InstrumentConfig, PricePoint } from './types';

export type SyntheticRegime = 'rising' | 'falling' | 'sideways';

function nextTradingDates(startIso: string, count: number): string[] {
  const dates: string[] = [];
  const d = new Date(`${startIso}T00:00:00Z`);
  while (dates.length < count) {
    const dayOfWeek = d.getUTCDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      const yyyy = d.getUTCFullYear();
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(d.getUTCDate()).padStart(2, '0');
      dates.push(`${yyyy}-${mm}-${dd}`);
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return dates;
}

function generateSeries(
  seed: number,
  startPrice: number,
  count: number,
  startIso: string,
  stepFn: (dayIndex: number, rng: () => number, prevReturn: number) => number,
): PricePoint[] {
  const dates = nextTradingDates(startIso, count);
  const rng = mulberry32(seed);
  const points: PricePoint[] = [];
  let price = startPrice;
  let prevReturn = 0;

  for (let i = 0; i < dates.length; i += 1) {
    if (i > 0) {
      const ret = stepFn(i, rng, prevReturn);
      prevReturn = ret;
      price = Math.max(1, Number((price * (1 + ret)).toFixed(2)));
    }
    points.push({ date: dates[i]!, close: price });
  }
  return points;
}

export interface CreateSyntheticOptions {
  regime: SyntheticRegime;
  name?: string;
  currency?: string;
  days?: number;
  seed?: number;
  startDate?: string;
}

export function createSyntheticInstrument(opts: CreateSyntheticOptions): InstrumentConfig {
  const seed = opts.seed !== undefined ? opts.seed >>> 0 : generateRandomSeed();
  const count = Math.min(260, Math.max(10, Math.round(opts.days ?? 90)));
  const startDate = opts.startDate ?? '2025-12-31';

  const defaults: Record<
    SyntheticRegime,
    { label: string; startPrice: number; stepFn: (i: number, rng: () => number) => number }
  > = {
    rising: {
      label: 'Synthetic Rising Market',
      startPrice: 112.4,
      stepFn: (_i, rng) => {
        const isUp = rng() < 0.65;
        const mag = 0.003 + rng() * 0.011;
        return isUp ? mag : -mag * 0.85;
      },
    },
    falling: {
      label: 'Synthetic Falling Market',
      startPrice: 76.8,
      stepFn: (_i, rng) => {
        const isDown = rng() < 0.65;
        const mag = 0.004 + rng() * 0.014;
        return isDown ? -mag : mag * 0.85;
      },
    },
    sideways: {
      label: 'Synthetic Sideways Swings',
      startPrice: 420.0,
      stepFn: (i, rng) => {
        const cyclePhase = Math.sin((i / 14) * Math.PI);
        const upProb = cyclePhase >= 0 ? 0.66 : 0.34;
        const isUp = rng() < upProb;
        const mag = 0.006 + rng() * 0.018;
        return isUp ? mag : -mag;
      },
    },
  };

  const preset = defaults[opts.regime];
  const points = generateSeries(seed, preset.startPrice, count, startDate, (i, rng) =>
    preset.stepFn(i, rng),
  );

  return {
    id: `synth-${opts.regime}-${seed}`,
    name: opts.name?.trim() || preset.label,
    currency: opts.currency?.trim() || 'USD',
    source: `Synthetic sample (${opts.regime}, seed ${seed})`,
    isSynthetic: true,
    points,
  };
}

export function createSyntheticInstruments(): InstrumentConfig[] {
  return [
    createSyntheticInstrument({
      regime: 'rising',
      name: 'Rising Market (Synthetic)',
      seed: 10101,
      days: 90,
    }),
    createSyntheticInstrument({
      regime: 'falling',
      name: 'Falling Market (Synthetic)',
      seed: 20202,
      days: 90,
    }),
    createSyntheticInstrument({
      regime: 'sideways',
      name: 'Sideways Market (Synthetic)',
      seed: 30303,
      days: 90,
    }),
  ];
}
