import type { AnalystId, MarketMove } from './types';

export function getAnalystPrediction(
  analyst: AnalystId,
  lastMarketMove: MarketMove | null,
): MarketMove {
  switch (analyst) {
    case 'bull':
      return 'up';
    case 'bear':
      return 'down';
    case 'trend':
      return lastMarketMove ?? 'up';
  }
}

export function getAllPredictions(
  lastMarketMove: MarketMove | null,
): Record<AnalystId, MarketMove> {
  return {
    bull: getAnalystPrediction('bull', lastMarketMove),
    bear: getAnalystPrediction('bear', lastMarketMove),
    trend: getAnalystPrediction('trend', lastMarketMove),
  };
}
