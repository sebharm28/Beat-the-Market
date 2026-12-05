import { getAllPredictions } from './analysts';
import { computeEta, computeRegretBound, HEDGE_N, weightsToProbs } from './hedge';
import {
  ANALYST_IDS,
  type AnalystId,
  type AnalystNumericMap,
  type InstrumentConfig,
  type MarketMove,
  type PricePoint,
  type RealMarketSeriesResult,
  type RealMarketStep,
} from './types';

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

/**
 * Parses either `YYYY-MM-DD` or `Dec 4, 2026` (month name, day, year).
 * Returns normalized `YYYY-MM-DD` string or null if invalid.
 */
export function parsePriceDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  // Format 1: YYYY-MM-DD
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return null;
    }
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  // Format 2: "Dec 4, 2026" or "December 04, 2026"
  const namedMatch = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/.exec(trimmed);
  if (namedMatch) {
    const monthKey = namedMatch[1]!.toLowerCase();
    const month = MONTH_MAP[monthKey];
    const day = Number(namedMatch[2]);
    const year = Number(namedMatch[3]);
    if (!month || !isValidCalendarDate(year, month, day)) {
      return null;
    }
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  return null;
}

/**
 * RFC-4180 compatible CSV line parser supporting quoted fields with commas and doubled quotes.
 */
function parseCsvRows(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new Error('Malformed CSV: unterminated quoted field.');
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export interface CsvMetadata {
  name?: string;
  currency?: string;
  identifier?: string;
  symbol?: string;
  source?: string;
}

export interface CsvParseResult {
  points: PricePoint[];
  meta?: CsvMetadata;
}

export function parsePriceCsv(csvText: string): CsvParseResult {
  if (!csvText || !csvText.trim()) {
    throw new Error('CSV file is empty.');
  }

  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('CSV must include a header row and at least two price rows.');
  }

  const header = rows[0]!.map((col) => col.trim().toLowerCase());
  const dateIdx = header.indexOf('date');
  const closeIdx = header.indexOf('close');

  if (dateIdx === -1 || closeIdx === -1) {
    throw new Error('CSV must contain required columns "date" and "close".');
  }

  const nameIdx = header.indexOf('name');
  const currencyIdx = header.indexOf('currency');
  const identifierIdx = header.indexOf('identifier');
  const symbolIdx = header.indexOf('symbol');
  const sourceIdx = header.indexOf('source');

  const meta: CsvMetadata = {};
  const firstDataRow = rows[1]!;
  if (nameIdx !== -1 && firstDataRow[nameIdx]?.trim()) {
    meta.name = firstDataRow[nameIdx]!.trim();
  }
  if (currencyIdx !== -1 && firstDataRow[currencyIdx]?.trim()) {
    meta.currency = firstDataRow[currencyIdx]!.trim();
  }
  if (identifierIdx !== -1 && firstDataRow[identifierIdx]?.trim()) {
    meta.identifier = firstDataRow[identifierIdx]!.trim();
  }
  if (symbolIdx !== -1 && firstDataRow[symbolIdx]?.trim()) {
    meta.symbol = firstDataRow[symbolIdx]!.trim();
  }
  if (sourceIdx !== -1 && firstDataRow[sourceIdx]?.trim()) {
    meta.source = firstDataRow[sourceIdx]!.trim();
  }

  const seenDates = new Set<string>();
  const points: PricePoint[] = [];

  for (let r = 1; r < rows.length; r += 1) {
    const cells = rows[r]!;
    const rawDate = cells[dateIdx] ?? '';
    const rawClose = cells[closeIdx] ?? '';

    const normalizedDate = parsePriceDate(rawDate);
    if (!normalizedDate) {
      throw new Error(
        `Invalid date "${rawDate.trim()}" on row ${r + 1}. Expected YYYY-MM-DD or "Dec 4, 2026".`,
      );
    }

    if (seenDates.has(normalizedDate)) {
      throw new Error(`Duplicate date "${normalizedDate}" on row ${r + 1}.`);
    }
    seenDates.add(normalizedDate);

    const normalizedCloseStr = rawClose.trim().replace(/,/g, '');
    if (!normalizedCloseStr) {
      throw new Error(`Missing close price on row ${r + 1}.`);
    }
    const close = Number(normalizedCloseStr);
    if (!Number.isFinite(close) || close <= 0) {
      throw new Error(`Invalid close price "${rawClose.trim()}" on row ${r + 1}.`);
    }

    points.push({ date: normalizedDate, close });
  }

  if (points.length < 2) {
    throw new Error('CSV must contain at least 2 daily closing prices.');
  }

  // Sort chronologically regardless of input row order
  points.sort((a, b) => a.date.localeCompare(b.date));

  // Verify at least one price change exists (not all unchanged)
  let changedDays = 0;
  for (let i = 1; i < points.length; i += 1) {
    if (points[i]!.close !== points[i - 1]!.close) {
      changedDays += 1;
    }
  }
  if (changedDays === 0) {
    throw new Error('CSV contains no price changes (all closing prices are identical).');
  }

  return {
    points,
    meta: Object.keys(meta).length > 0 ? meta : undefined,
  };
}

/**
 * Evaluates Exponential Weights (Alg. 4.8) across a real/synthetic price series.
 * Unchanged days (close_t === close_{t-1}) are skipped.
 */
export function evaluateRealMarketSeries(instrument: InstrumentConfig): RealMarketSeriesResult {
  const sortedPoints = [...instrument.points].sort((a, b) => a.date.localeCompare(b.date));

  interface EvaluatedDayInput {
    date: string;
    prevDate: string;
    close: number;
    prevClose: number;
    move: MarketMove;
  }

  const evaluated: EvaluatedDayInput[] = [];
  let skippedDays = 0;
  let upDays = 0;
  let downDays = 0;

  for (let i = 1; i < sortedPoints.length; i += 1) {
    const prev = sortedPoints[i - 1]!;
    const curr = sortedPoints[i]!;
    if (curr.close === prev.close) {
      skippedDays += 1;
      continue;
    }
    const move: MarketMove = curr.close > prev.close ? 'up' : 'down';
    if (move === 'up') {
      upDays += 1;
    } else {
      downDays += 1;
    }
    evaluated.push({
      date: curr.date,
      prevDate: prev.date,
      close: curr.close,
      prevClose: prev.close,
      move,
    });
  }

  const totalDays = evaluated.length;
  const eta = computeEta(totalDays, HEDGE_N);
  const bound = computeRegretBound(totalDays, HEDGE_N);

  const weights: AnalystNumericMap = { bull: 1, bear: 1, trend: 1 };
  const initialProbs = weightsToProbs(weights);
  let probs = { ...initialProbs };

  let cumLoss = 0;
  const cumAnalystLosses: AnalystNumericMap = { bull: 0, bear: 0, trend: 0 };
  let lastMove: MarketMove | null = null;
  const steps: RealMarketStep[] = [];

  for (let i = 0; i < evaluated.length; i += 1) {
    const entry = evaluated[i]!;
    const predictions = getAllPredictions(lastMove);
    const analystLosses: AnalystNumericMap = {
      bull: predictions.bull === entry.move ? 0 : 1,
      bear: predictions.bear === entry.move ? 0 : 1,
      trend: predictions.trend === entry.move ? 0 : 1,
    };

    let expectedLoss = 0;
    for (const id of ANALYST_IDS) {
      expectedLoss += probs[id] * analystLosses[id];
    }

    cumLoss += expectedLoss;
    cumAnalystLosses.bull += analystLosses.bull;
    cumAnalystLosses.bear += analystLosses.bear;
    cumAnalystLosses.trend += analystLosses.trend;

    const bestAnalystLoss = Math.min(
      cumAnalystLosses.bull,
      cumAnalystLosses.bear,
      cumAnalystLosses.trend,
    );
    const regret = cumLoss - bestAnalystLoss;

    const probsBefore = { ...probs };
    weights.bull *= Math.exp(-eta * analystLosses.bull);
    weights.bear *= Math.exp(-eta * analystLosses.bear);
    weights.trend *= Math.exp(-eta * analystLosses.trend);
    probs = weightsToProbs(weights);

    steps.push({
      day: i + 1,
      date: entry.date,
      prevDate: entry.prevDate,
      close: entry.close,
      prevClose: entry.prevClose,
      marketMove: entry.move,
      predictions,
      probsBefore,
      probsAfter: { ...probs },
      analystLosses,
      expectedLoss,
      cumLoss,
      cumAnalystLosses: { ...cumAnalystLosses },
      bestAnalystLoss,
      regret,
    });

    lastMove = entry.move;
  }

  const finalAnalystLosses = { ...cumAnalystLosses };
  let bestAnalyst: AnalystId = 'bull';
  let bestAnalystLoss = finalAnalystLosses.bull;
  for (const id of ANALYST_IDS) {
    if (finalAnalystLosses[id] < bestAnalystLoss) {
      bestAnalyst = id;
      bestAnalystLoss = finalAnalystLosses[id];
    }
  }

  const startDate = sortedPoints[0]?.date ?? '';
  const endDate = sortedPoints[sortedPoints.length - 1]?.date ?? '';

  return {
    instrument,
    startDate,
    endDate,
    totalDays,
    skippedDays,
    upDays,
    downDays,
    eta,
    bound,
    steps,
    initialProbs,
    finalProbs: { ...probs },
    finalLoss: cumLoss,
    finalAnalystLosses,
    bestAnalyst,
    bestAnalystLoss,
    finalRegret: cumLoss - bestAnalystLoss,
  };
}
