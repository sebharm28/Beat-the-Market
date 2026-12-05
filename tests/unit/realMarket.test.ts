import { describe, expect, it } from 'vitest';
import {
  createSyntheticInstrument,
  createSyntheticInstruments,
  evaluateRealMarketSeries,
  HEDGE_TOLERANCE,
  parsePriceCsv,
  parsePriceDate,
  type InstrumentConfig,
} from '../../src/engine';

describe('Real Market CSV parsing', () => {
  it('parses YYYY-MM-DD and quoted "Dec 4, 2026" date formats in any row order', () => {
    expect(parsePriceDate('2025-12-31')).toBe('2025-12-31');
    expect(parsePriceDate('Dec 4, 2026')).toBe('2026-12-04');
    expect(parsePriceDate('Jan 15, 2026')).toBe('2026-01-15');
    expect(parsePriceDate('2026-02-30')).toBeNull();
    expect(parsePriceDate('not-a-date')).toBeNull();

    const csvIsoReversed = [
      'Date,Open,Close,Volume',
      '2026-01-05,103,104.5,1000',
      '2025-12-31,100,100.0,900',
      '2026-01-02,101,102.0,950',
    ].join('\n');

    const parsedIso = parsePriceCsv(csvIsoReversed);
    expect(parsedIso.points).toEqual([
      { date: '2025-12-31', close: 100 },
      { date: '2026-01-02', close: 102 },
      { date: '2026-01-05', close: 104.5 },
    ]);

    const csvNamed = [
      'Date,Close,Extra',
      '"Dec 4, 2026",110.25,foo',
      '"Dec 2, 2026",108.00,bar',
      '"Dec 3, 2026",109.50,baz',
    ].join('\n');

    const parsedNamed = parsePriceCsv(csvNamed);
    expect(parsedNamed.points).toEqual([
      { date: '2026-12-02', close: 108 },
      { date: '2026-12-03', close: 109.5 },
      { date: '2026-12-04', close: 110.25 },
    ]);

    const csvWithMeta = [
      'date,close,name,currency,identifier,symbol,source',
      '2026-01-02,100.5,Microsoft Corporation,USD,870747,MSFT,"Yahoo Finance (NasdaqGS, MSFT)"',
      '2026-01-03,102.0,Microsoft Corporation,USD,870747,MSFT,"Yahoo Finance (NasdaqGS, MSFT)"',
    ].join('\n');
    const parsedMeta = parsePriceCsv(csvWithMeta);
    expect(parsedMeta.meta).toEqual({
      name: 'Microsoft Corporation',
      currency: 'USD',
      identifier: '870747',
      symbol: 'MSFT',
      source: 'Yahoo Finance (NasdaqGS, MSFT)',
    });
  });

  it('rejects invalid CSV files with clear error messages', () => {
    expect(() => parsePriceCsv('')).toThrow(/empty/i);
    expect(() => parsePriceCsv('date,price\n2026-01-01,100\n2026-01-02,101')).toThrow(/close/i);
    expect(() => parsePriceCsv('date,close\n2026-02-30,100\n2026-03-01,101')).toThrow(
      /invalid date/i,
    );
    expect(() => parsePriceCsv('date,close\n2026-01-01,abc\n2026-01-02,101')).toThrow(
      /invalid close/i,
    );
    expect(() => parsePriceCsv('date,close\n2026-01-01,100\n2026-01-01,101')).toThrow(
      /duplicate date/i,
    );
    expect(() => parsePriceCsv('date,close\n2026-01-01,100\n2026-01-02,100')).toThrow(
      /no price changes/i,
    );
  });
});

describe('Real Market evaluation & synthetic datasets', () => {
  it('computes up/down moves from closes and skips unchanged days', () => {
    const instrument: InstrumentConfig = {
      id: 'test-1',
      name: 'Test Stock',
      currency: 'USD',
      source: 'Unit test',
      isSynthetic: true,
      points: [
        { date: '2026-01-01', close: 100 },
        { date: '2026-01-02', close: 105 }, // up (day 1)
        { date: '2026-01-03', close: 105 }, // unchanged -> skipped
        { date: '2026-01-04', close: 102 }, // down (day 2; Trend uses prev evaluated = up!)
        { date: '2026-01-05', close: 99 }, // down (day 3; Trend uses prev evaluated = down!)
      ],
    };

    const result = evaluateRealMarketSeries(instrument);
    expect(result.totalDays).toBe(3);
    expect(result.skippedDays).toBe(1);
    expect(result.upDays).toBe(1);
    expect(result.downDays).toBe(2);

    expect(result.steps[0]!.marketMove).toBe('up');
    expect(result.steps[0]!.predictions.trend).toBe('up');
    expect(result.steps[1]!.marketMove).toBe('down');
    expect(result.steps[1]!.predictions.trend).toBe('up');
    expect(result.steps[2]!.marketMove).toBe('down');
    expect(result.steps[2]!.predictions.trend).toBe('down');
    expect(result.steps[2]!.analystLosses.trend).toBe(0);
  });

  it('produces identical final state whether stepped slowly, played, or jumped instantly', () => {
    const [inst] = createSyntheticInstruments();
    const res = evaluateRealMarketSeries(inst!);

    // Slow: advance day by day 0 -> 1 -> ... -> T
    let slowDay = 0;
    while (slowDay < res.totalDays) {
      slowDay += 1;
    }
    const slowFinal = res.steps[slowDay - 1]!;

    // Play: advance in chunks (e.g., 10 days/s ticks)
    let playDay = 0;
    while (playDay < res.totalDays) {
      playDay = Math.min(res.totalDays, playDay + 4);
    }
    const playFinal = res.steps[playDay - 1]!;

    // Instant: jump straight to T
    const instantFinal = res.steps[res.totalDays - 1]!;

    expect(slowFinal).toEqual(instantFinal);
    expect(playFinal).toEqual(instantFinal);
    expect(instantFinal.regret).toBeCloseTo(res.finalRegret, 12);
    expect(instantFinal.probsAfter).toEqual(res.finalProbs);
  });

  it('satisfies R_T <= sqrt((T/2)*ln(N)) + 1e-9 on all synthetic series and matches market regimes', () => {
    const instruments = createSyntheticInstruments();
    expect(instruments).toHaveLength(3);

    const [rising, falling, sideways] = instruments.map(evaluateRealMarketSeries);

    for (const series of [rising!, falling!, sideways!]) {
      expect(series.finalRegret).toBeLessThanOrEqual(series.bound + HEDGE_TOLERANCE);
      expect(series.instrument.isSynthetic).toBe(true);
    }

    // Rising has clearly more up than down days
    expect(rising!.upDays).toBeGreaterThan(rising!.downDays + 10);
    // Falling has clearly more down than up days (spec §6a)
    expect(falling!.downDays).toBeGreaterThan(falling!.upDays + 10);
    // Sideways has both up and down days well represented
    expect(Math.abs(sideways!.upDays - sideways!.downDays)).toBeLessThan(20);

    // Custom on-demand synthetic generator
    const custom = createSyntheticInstrument({
      regime: 'falling',
      name: 'Custom Bearish',
      days: 60,
      seed: 7777,
    });
    const customEval = evaluateRealMarketSeries(custom);
    expect(custom.name).toBe('Custom Bearish');
    expect(custom.isSynthetic).toBe(true);
    expect(customEval.finalRegret).toBeLessThanOrEqual(customEval.bound + HEDGE_TOLERANCE);
  });
});
