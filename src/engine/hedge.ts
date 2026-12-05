import { getAllPredictions } from './analysts';
import {
  ANALYST_IDS,
  type AnalystNumericMap,
  type HedgeDayRecord,
  type HedgeRunState,
  type MarketMove,
} from './types';

export const HEDGE_N = 3;
export const HEDGE_TOLERANCE = 1e-9;

/**
 * Learning rate eta = sqrt(8 * ln(N) / T), Alg. 4.8.
 */
export function computeEta(totalDays: number, numExperts = HEDGE_N): number {
  if (totalDays <= 0) {
    return 0;
  }
  return Math.sqrt((8 * Math.log(numExperts)) / totalDays);
}

/**
 * Theoretical regret bound sqrt((T / 2) * ln(N)), Thm. 4.10.
 */
export function computeRegretBound(totalDays: number, numExperts = HEDGE_N): number {
  if (totalDays <= 0) {
    return 0;
  }
  return Math.sqrt((totalDays / 2) * Math.log(numExperts));
}

export function weightsToProbs(weights: AnalystNumericMap): AnalystNumericMap {
  const sum = weights.bull + weights.bear + weights.trend;
  if (sum <= 0) {
    return { bull: 1 / 3, bear: 1 / 3, trend: 1 / 3 };
  }
  return {
    bull: weights.bull / sum,
    bear: weights.bear / sum,
    trend: weights.trend / sum,
  };
}

export function createInitialHedgeState(totalDays: number): HedgeRunState {
  const weights: AnalystNumericMap = { bull: 1, bear: 1, trend: 1 };
  return {
    totalDays,
    eta: computeEta(totalDays, HEDGE_N),
    bound: computeRegretBound(totalDays, HEDGE_N),
    weights,
    probs: weightsToProbs(weights),
    history: [],
    cumLoss: 0,
    cumAnalystLosses: { bull: 0, bear: 0, trend: 0 },
    lastMarketMove: null,
  };
}

export function stepHedge(
  state: HedgeRunState,
  marketMove: MarketMove,
  marketReason?: string,
): HedgeRunState {
  const day = state.history.length + 1;
  const predictions = getAllPredictions(state.lastMarketMove);
  const analystLosses: AnalystNumericMap = {
    bull: predictions.bull === marketMove ? 0 : 1,
    bear: predictions.bear === marketMove ? 0 : 1,
    trend: predictions.trend === marketMove ? 0 : 1,
  };

  let expectedLoss = 0;
  for (const id of ANALYST_IDS) {
    expectedLoss += state.probs[id] * analystLosses[id];
  }

  const cumLoss = state.cumLoss + expectedLoss;
  const cumAnalystLosses: AnalystNumericMap = {
    bull: state.cumAnalystLosses.bull + analystLosses.bull,
    bear: state.cumAnalystLosses.bear + analystLosses.bear,
    trend: state.cumAnalystLosses.trend + analystLosses.trend,
  };
  const bestAnalystLoss = Math.min(
    cumAnalystLosses.bull,
    cumAnalystLosses.bear,
    cumAnalystLosses.trend,
  );
  const regret = cumLoss - bestAnalystLoss;

  const weightsAfter: AnalystNumericMap = {
    bull: state.weights.bull * Math.exp(-state.eta * analystLosses.bull),
    bear: state.weights.bear * Math.exp(-state.eta * analystLosses.bear),
    trend: state.weights.trend * Math.exp(-state.eta * analystLosses.trend),
  };
  const probsAfter = weightsToProbs(weightsAfter);

  const record: HedgeDayRecord = {
    day,
    predictions,
    weightsBefore: { ...state.weights },
    probs: { ...state.probs },
    marketMove,
    marketReason,
    analystLosses,
    expectedLoss,
    cumLoss,
    cumAnalystLosses,
    bestAnalystLoss,
    regret,
    weightsAfter,
    probsAfter,
  };

  return {
    ...state,
    weights: weightsAfter,
    probs: probsAfter,
    history: [...state.history, record],
    cumLoss,
    cumAnalystLosses,
    lastMarketMove: marketMove,
  };
}
