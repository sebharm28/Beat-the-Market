import { mulberry32 } from './rng';
import type { InstrumentConfig, PricePoint } from './types';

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
  stepFn: (dayIndex: number, rng: () => number, prevReturn: number) => number,
): PricePoint[] {
  const dates = nextTradingDates('2025-12-31', count);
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

export function createSyntheticInstruments(): InstrumentConfig[] {
  // 1. Rising market: clearly more up days (~64% up)
  const risingPoints = generateSeries(10101, 112.4, 90, (_i, rng) => {
    const u = rng();
    const isUp = u < 0.65;
    const mag = 0.003 + rng() * 0.011;
    return isUp ? mag : -mag * 0.85;
  });

  // 2. Falling market: clearly more down days (~65% down)
  const fallingPoints = generateSeries(20202, 76.8, 90, (_i, rng) => {
    const u = rng();
    const isDown = u < 0.65;
    const mag = 0.004 + rng() * 0.014;
    return isDown ? -mag : mag * 0.85;
  });

  // 3. Sideways market with large swings (multi-day runs up and down)
  const sidewaysPoints = generateSeries(30303, 420.0, 90, (i, rng) => {
    const cyclePhase = Math.sin((i / 14) * Math.PI);
    const upProb = cyclePhase >= 0 ? 0.66 : 0.34;
    const isUp = rng() < upProb;
    const mag = 0.006 + rng() * 0.018;
    return isUp ? mag : -mag;
  });

  return [
    {
      id: 'synth-rising',
      name: 'MSCI World ETF (Synthetic)',
      currency: 'USD',
      source: 'Built-in synthetic sample',
      isSynthetic: true,
      points: risingPoints,
    },
    {
      id: 'synth-falling',
      name: 'Nike (Synthetic)',
      currency: 'USD',
      source: 'Built-in synthetic sample',
      isSynthetic: true,
      points: fallingPoints,
    },
    {
      id: 'synth-sideways',
      name: 'Microsoft (Synthetic)',
      currency: 'USD',
      source: 'Built-in synthetic sample',
      isSynthetic: true,
      points: sidewaysPoints,
    },
  ];
}
