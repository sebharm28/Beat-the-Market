import { getAllPredictions } from './analysts';
import { HEDGE_TOLERANCE, stepHedge } from './hedge';
import {
  allChipSplits,
  computeAnalystLossesTenths,
  computeBestAnalystLossTenths,
  computeRegretTenths,
  computeTeamLossTenths,
  formatTenths,
} from './scoring';
import {
  ANALYST_IDS,
  type AiStrategy,
  type AllocationMode,
  type AnalystNumericMap,
  type ChipAllocation,
  type HedgeRunState,
  type MarketMove,
} from './types';

export interface AiDecision {
  move: MarketMove;
  reason: string;
}

export interface TeamAiContext {
  strategy: AiStrategy;
  chips: ChipAllocation;
  day: number;
  totalDays: number;
  cumTeamLossTenths: number;
  cumAnalystLossesTenths: AnalystNumericMap;
  lastMarketMove: MarketMove | null;
  mode: AllocationMode;
}

function addAnalystMaps(a: AnalystNumericMap, b: AnalystNumericMap): AnalystNumericMap {
  return {
    bull: a.bull + b.bull,
    bear: a.bear + b.bear,
    trend: a.trend + b.trend,
  };
}

function buildGreedyReason(
  chips: ChipAllocation,
  predictions: Record<'bull' | 'bear' | 'trend', MarketMove>,
  chosen: MarketMove,
  upLoss: number,
  downLoss: number,
  upRegret: number,
  downRegret: number,
): string {
  const upChips = ANALYST_IDS.reduce((acc, id) => acc + (predictions[id] === 'up' ? chips[id] : 0), 0);
  const downChips = 10 - upChips;

  if (upLoss !== downLoss) {
    if (chosen === 'down') {
      if (upChips === 10) {
        return 'All 10 chips bet on UP, so the market goes DOWN.';
      }
      return `Most of your chips (${upChips}/10) bet on UP, so the market goes DOWN.`;
    }
    if (downChips === 10) {
      return 'All 10 chips bet on DOWN, so the market goes UP.';
    }
    return `Most of your chips (${downChips}/10) bet on DOWN, so the market goes UP.`;
  }

  if (upRegret !== downRegret) {
    return `Both moves cause loss ${formatTenths(upLoss)}, so the market goes ${chosen.toUpperCase()} to raise your regret.`;
  }

  return `Both moves tie on loss (${formatTenths(upLoss)}) and regret, so the market defaults to UP.`;
}

function evalGreedy(ctx: TeamAiContext): AiDecision {
  const predictions = getAllPredictions(ctx.lastMarketMove);
  const upLosses = computeAnalystLossesTenths(predictions, 'up');
  const downLosses = computeAnalystLossesTenths(predictions, 'down');

  const upTeamLoss = computeTeamLossTenths(ctx.chips, upLosses);
  const downTeamLoss = computeTeamLossTenths(ctx.chips, downLosses);

  const upRegret = computeRegretTenths(
    ctx.cumTeamLossTenths + upTeamLoss,
    addAnalystMaps(ctx.cumAnalystLossesTenths, upLosses),
  );
  const downRegret = computeRegretTenths(
    ctx.cumTeamLossTenths + downTeamLoss,
    addAnalystMaps(ctx.cumAnalystLossesTenths, downLosses),
  );

  let move: MarketMove = 'up';
  if (downTeamLoss > upTeamLoss) {
    move = 'down';
  } else if (downTeamLoss === upTeamLoss && downRegret > upRegret) {
    move = 'down';
  }

  return {
    move,
    reason: buildGreedyReason(
      ctx.chips,
      predictions,
      move,
      upTeamLoss,
      downTeamLoss,
      upRegret,
      downRegret,
    ),
  };
}

function maxFinalRegretFixedSplit(
  chips: ChipAllocation,
  remainingAfterFirst: number,
  firstMove: MarketMove,
  cumTeamLossTenths: number,
  cumAnalystLossesTenths: AnalystNumericMap,
  lastMarketMove: MarketMove | null,
): number {
  const firstPreds = getAllPredictions(lastMarketMove);
  const firstLosses = computeAnalystLossesTenths(firstPreds, firstMove);
  const baseTeamLoss = cumTeamLossTenths + computeTeamLossTenths(chips, firstLosses);
  const baseAnalystLosses = addAnalystMaps(cumAnalystLossesTenths, firstLosses);

  const totalSeqs = 1 << remainingAfterFirst;
  let bestRegret = -Infinity;

  for (let mask = 0; mask < totalSeqs; mask += 1) {
    let teamLoss = baseTeamLoss;
    let bullLoss = baseAnalystLosses.bull;
    let bearLoss = baseAnalystLosses.bear;
    let trendLoss = baseAnalystLosses.trend;
    let prev: MarketMove = firstMove;

    for (let step = 0; step < remainingAfterFirst; step += 1) {
      const m: MarketMove = (mask & (1 << step)) === 0 ? 'up' : 'down';
      const trendPred = prev;
      const bWrong = m === 'down';
      const rWrong = m === 'up';
      const tWrong = trendPred !== m;

      if (bWrong) {
        bullLoss += 10;
        teamLoss += chips.bull;
      }
      if (rWrong) {
        bearLoss += 10;
        teamLoss += chips.bear;
      }
      if (tWrong) {
        trendLoss += 10;
        teamLoss += chips.trend;
      }
      prev = m;
    }

    const bestExpert = Math.min(bullLoss, bearLoss, trendLoss);
    const regret = teamLoss - bestExpert;
    if (regret > bestRegret) {
      bestRegret = regret;
    }
  }

  return bestRegret;
}

function evalRegretLookahead(ctx: TeamAiContext): AiDecision {
  const remainingAfterFirst = Math.max(0, ctx.totalDays - ctx.day);
  const upMax = maxFinalRegretFixedSplit(
    ctx.chips,
    remainingAfterFirst,
    'up',
    ctx.cumTeamLossTenths,
    ctx.cumAnalystLossesTenths,
    ctx.lastMarketMove,
  );
  const downMax = maxFinalRegretFixedSplit(
    ctx.chips,
    remainingAfterFirst,
    'down',
    ctx.cumTeamLossTenths,
    ctx.cumAnalystLossesTenths,
    ctx.lastMarketMove,
  );

  const move: MarketMove = downMax > upMax ? 'down' : 'up';
  const best = Math.max(upMax, downMax);
  const reason =
    upMax === downMax
      ? `Both directions allow final regret up to ${formatTenths(best)} if you hold this split, so the market defaults to UP.`
      : `Going ${move.toUpperCase()} opens a path to final regret ${formatTenths(best)} if you keep this split.`;

  return { move, reason };
}

// Pure deterministic cache for exact minimax game-tree values (in tenths).
// Key: `${remaining}|${prevMoveCode}|${dBull}|${dBear}|${dTrend}|${modeCode}`
// Value: min_{future splits} max_{future moves} (futureTeamLoss - min_i(d_i + futureAnalystLoss_i))
const minimaxMemo = new Map<string, number>();

function solveMinimaxNormalized(
  remainingDays: number,
  prevMove: MarketMove | null,
  dBull: number,
  dBear: number,
  dTrend: number,
  mode: AllocationMode,
): number {
  if (remainingDays === 0) {
    return 0;
  }

  const prevCode = prevMove === null ? 'n' : prevMove === 'up' ? 'u' : 'd';
  const modeCode = mode === 'all-in' ? 'a' : 'f';
  const key = `${remainingDays}|${prevCode}|${dBull}|${dBear}|${dTrend}|${modeCode}`;
  const cached = minimaxMemo.get(key);
  if (cached !== undefined) {
    return cached;
  }

  const trendPred: MarketMove = prevMove ?? 'up';

  // Compute sub-values after 'up' and 'down' (independent of team's chip split today!)
  // Move 'up': bull=0, bear=10, trend=(trendPred==='up'?0:10)
  const upB = dBull;
  const upR = dBear + 10;
  const upT = dTrend + (trendPred === 'up' ? 0 : 10);
  const upMin = Math.min(upB, upR, upT);
  const subUp =
    solveMinimaxNormalized(
      remainingDays - 1,
      'up',
      upB - upMin,
      upR - upMin,
      upT - upMin,
      mode,
    ) - upMin;

  // Move 'down': bull=10, bear=0, trend=(trendPred==='down'?0:10)
  const downB = dBull + 10;
  const downR = dBear;
  const downT = dTrend + (trendPred === 'down' ? 0 : 10);
  const downMin = Math.min(downB, downR, downT);
  const subDown =
    solveMinimaxNormalized(
      remainingDays - 1,
      'down',
      downB - downMin,
      downR - downMin,
      downT - downMin,
      mode,
    ) - downMin;

  const splits = allChipSplits(mode);
  let bestTeamVal = Infinity;

  for (let i = 0; i < splits.length; i += 1) {
    const split = splits[i]!;
    const lossUp = split.bear + (trendPred === 'up' ? 0 : split.trend);
    const lossDown = split.bull + (trendPred === 'down' ? 0 : split.trend);

    const valUp = lossUp + subUp;
    const valDown = lossDown + subDown;
    const worstForTeam = valUp >= valDown ? valUp : valDown;

    if (worstForTeam < bestTeamVal) {
      bestTeamVal = worstForTeam;
    }
  }

  minimaxMemo.set(key, bestTeamVal);
  return bestTeamVal;
}

/**
 * Exact minimax forced regret in tenths from day 1 for a given horizon T and mode.
 */
export function computeMinimaxValueTenths(totalDays: number, mode: AllocationMode): number {
  return solveMinimaxNormalized(totalDays, null, 0, 0, 0, mode);
}

function forcedRegretAfterMove(
  move: MarketMove,
  ctx: TeamAiContext,
): number {
  const predictions = getAllPredictions(ctx.lastMarketMove);
  const losses = computeAnalystLossesTenths(predictions, move);
  const nextTeamLoss = ctx.cumTeamLossTenths + computeTeamLossTenths(ctx.chips, losses);
  const nextAnalystLosses = addAnalystMaps(ctx.cumAnalystLossesTenths, losses);

  const minExpert = computeBestAnalystLossTenths(nextAnalystLosses);
  const remaining = Math.max(0, ctx.totalDays - ctx.day);
  const futureVal =
    solveMinimaxNormalized(
      remaining,
      move,
      nextAnalystLosses.bull - minExpert,
      nextAnalystLosses.bear - minExpert,
      nextAnalystLosses.trend - minExpert,
      ctx.mode,
    ) - minExpert;

  return nextTeamLoss + futureVal;
}

function evalMinimax(ctx: TeamAiContext): AiDecision {
  const upForced = forcedRegretAfterMove('up', ctx);
  const downForced = forcedRegretAfterMove('down', ctx);

  const move: MarketMove = downForced > upForced ? 'down' : 'up';
  const guaranteed = Math.max(upForced, downForced);

  const reason =
    upForced === downForced
      ? `Either move guarantees final regret at least ${formatTenths(guaranteed)} against optimal play, so the market defaults to UP.`
      : `Going ${move.toUpperCase()} guarantees the market at least ${formatTenths(guaranteed)} final regret even against optimal play.`;

  return { move, reason };
}

export function chooseAiMarketMove(ctx: TeamAiContext): AiDecision {
  switch (ctx.strategy) {
    case 'greedy':
      return evalGreedy(ctx);
    case 'regret':
      return evalRegretLookahead(ctx);
    case 'minimax':
      return evalMinimax(ctx);
  }
}

export function chooseAiMarketMoveForHedge(
  strategy: AiStrategy,
  hedgeState: HedgeRunState,
): AiDecision {
  const remaining = Math.max(1, hedgeState.totalDays - hedgeState.history.length);

  if (strategy === 'greedy') {
    const upState = stepHedge(hedgeState, 'up');
    const downState = stepHedge(hedgeState, 'down');
    const upRec = upState.history[upState.history.length - 1]!;
    const downRec = downState.history[downState.history.length - 1]!;

    let move: MarketMove = 'up';
    if (downRec.expectedLoss > upRec.expectedLoss + HEDGE_TOLERANCE) {
      move = 'down';
    } else if (
      Math.abs(downRec.expectedLoss - upRec.expectedLoss) <= HEDGE_TOLERANCE &&
      downRec.regret > upRec.regret + HEDGE_TOLERANCE
    ) {
      move = 'down';
    }

    const lossVal = move === 'up' ? upRec.expectedLoss : downRec.expectedLoss;
    return {
      move,
      reason: `Going ${move.toUpperCase()} maximizes the algorithm's immediate expected loss (${lossVal.toFixed(2)}).`,
    };
  }

  // For both 'regret' and 'minimax' against Hedge (T <= 8, at most 256 sequences):
  const totalSeqs = 1 << (remaining - 1);

  const bestForFirstMove = (firstMove: MarketMove): number => {
    let best = -Infinity;
    for (let mask = 0; mask < totalSeqs; mask += 1) {
      if (strategy === 'minimax') {
        let cur = stepHedge(hedgeState, firstMove);
        for (let step = 0; step < remaining - 1; step += 1) {
          const m: MarketMove = (mask & (1 << step)) === 0 ? 'up' : 'down';
          cur = stepHedge(cur, m);
        }
        const last = cur.history[cur.history.length - 1]!;
        if (last.regret > best) {
          best = last.regret;
        }
      } else {
        // 'regret': hold current probs constant for remaining days
        const fixedProbs = hedgeState.probs;
        let cumLoss = hedgeState.cumLoss;
        let bullL = hedgeState.cumAnalystLosses.bull;
        let bearL = hedgeState.cumAnalystLosses.bear;
        let trendL = hedgeState.cumAnalystLosses.trend;
        let prev = hedgeState.lastMarketMove;

        for (let step = 0; step < remaining; step += 1) {
          const m: MarketMove =
            step === 0 ? firstMove : (mask & (1 << (step - 1))) === 0 ? 'up' : 'down';
          const preds = getAllPredictions(prev);
          const bl = preds.bull === m ? 0 : 1;
          const rl = preds.bear === m ? 0 : 1;
          const tl = preds.trend === m ? 0 : 1;
          cumLoss += fixedProbs.bull * bl + fixedProbs.bear * rl + fixedProbs.trend * tl;
          bullL += bl;
          bearL += rl;
          trendL += tl;
          prev = m;
        }
        const reg = cumLoss - Math.min(bullL, bearL, trendL);
        if (reg > best) {
          best = reg;
        }
      }
    }
    return best;
  };

  const upBest = bestForFirstMove('up');
  const downBest = bestForFirstMove('down');
  const move: MarketMove = downBest > upBest + HEDGE_TOLERANCE ? 'down' : 'up';
  const bestVal = Math.max(upBest, downBest);

  return {
    move,
    reason: `Going ${move.toUpperCase()} targets the highest final regret (${bestVal.toFixed(2)}) over the remaining days.`,
  };
}
