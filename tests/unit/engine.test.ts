import { describe, expect, it } from 'vitest';
import {
  allChipSplits,
  chooseAiMarketMove,
  computeAnalystLossesTenths,
  computeMinimaxValueTenths,
  computeRegretBound,
  computeRegretTenths,
  computeTeamLossTenths,
  createInitialHedgeState,
  createInitialSession,
  createSyntheticInstruments,
  drawChipAnalyst,
  drawChipSlot,
  exportScoreboardCsv,
  exportSessionJson,
  formatTenths,
  getAllPredictions,
  getAnalystPrediction,
  getScoreboardRows,
  HEDGE_N,
  HEDGE_TOLERANCE,
  mulberry32,
  replaySessionExport,
  sessionReducer,
  stepHedge,
  validateChips,
  type AnalystNumericMap,
  type ChipAllocation,
  type MarketMove,
} from '../../src/engine';

describe('Analysts & exact tenths scoring', () => {
  it('predicts correctly for Bull, Bear, and Trend (day 1 and after moves)', () => {
    expect(getAllPredictions(null)).toEqual({ bull: 'up', bear: 'down', trend: 'up' });
    expect(getAllPredictions('up')).toEqual({ bull: 'up', bear: 'down', trend: 'up' });
    expect(getAllPredictions('down')).toEqual({ bull: 'up', bear: 'down', trend: 'down' });
    expect(getAnalystPrediction('trend', null)).toBe('up');
    expect(getAnalystPrediction('trend', 'down')).toBe('down');
    expect(getAnalystPrediction('trend', 'up')).toBe('up');
  });

  it('computes exact tenths losses and regret without floating-point drift', () => {
    const preds = getAllPredictions(null); // bull: up, bear: down, trend: up
    const lossesDown = computeAnalystLossesTenths(preds, 'down');
    expect(lossesDown).toEqual({ bull: 10, bear: 0, trend: 10 });

    const chips: ChipAllocation = { bull: 3, bear: 5, trend: 2 };
    const teamLoss = computeTeamLossTenths(chips, lossesDown);
    expect(teamLoss).toBe(5); // 0.5
    expect(formatTenths(teamLoss)).toBe('0.5');

    // Day 2: prev was down -> trend predicts down
    const preds2 = getAllPredictions('down');
    const lossesUp = computeAnalystLossesTenths(preds2, 'up');
    expect(lossesUp).toEqual({ bull: 0, bear: 10, trend: 10 });

    const chips2: ChipAllocation = { bull: 7, bear: 1, trend: 2 };
    const teamLoss2 = computeTeamLossTenths(chips2, lossesUp);
    expect(teamLoss2).toBe(3); // 0.3

    const cumAnalyst: AnalystNumericMap = {
      bull: lossesDown.bull + lossesUp.bull,
      bear: lossesDown.bear + lossesUp.bear,
      trend: lossesDown.trend + lossesUp.trend,
    };
    // bull=10, bear=10, trend=20 => best=10; team=8 => regret = -2 (-0.2)
    expect(computeRegretTenths(teamLoss + teamLoss2, cumAnalyst)).toBe(-2);
    expect(formatTenths(-2)).toBe('-0.2');
  });

  it('matches Q2 example: 50/50 on Bull/Bear against four up days gives R_4 = 2.0', () => {
    const chips: ChipAllocation = { bull: 5, bear: 5, trend: 0 };
    let cumTeam = 0;
    const cumAnalysts: AnalystNumericMap = { bull: 0, bear: 0, trend: 0 };
    let prev: MarketMove | null = null;

    for (let day = 1; day <= 4; day += 1) {
      const preds = getAllPredictions(prev);
      const losses = computeAnalystLossesTenths(preds, 'up');
      cumTeam += computeTeamLossTenths(chips, losses);
      cumAnalysts.bull += losses.bull;
      cumAnalysts.bear += losses.bear;
      cumAnalysts.trend += losses.trend;
      prev = 'up';
    }

    expect(cumTeam).toBe(20); // 2.0
    expect(cumAnalysts.bull).toBe(0);
    expect(cumAnalysts.bear).toBe(40);
    expect(cumAnalysts.trend).toBe(0);
    expect(computeRegretTenths(cumTeam, cumAnalysts)).toBe(20); // R_4 = 2.0
  });
});

describe('Chip-board validation', () => {
  it('validates sum 10, non-negative integers, and Round-1 all-in rule', () => {
    expect(validateChips({ bull: 10, bear: 0, trend: 0 }, 'all-in').valid).toBe(true);
    expect(validateChips({ bull: 5, bear: 5, trend: 0 }, 'all-in').valid).toBe(false);
    expect(validateChips({ bull: 5, bear: 5, trend: 0 }, 'free').valid).toBe(true);
    expect(validateChips({ bull: 3, bear: 3, trend: 3 }, 'free').valid).toBe(false);
    expect(validateChips({ bull: 11, bear: -1, trend: 0 }, 'free').valid).toBe(false);
    expect(validateChips({ bull: 5.5, bear: 4.5, trend: 0 }, 'free').valid).toBe(false);
  });

  it('draws Round 2 chip proportionally to allocation and returns exact slot', () => {
    const chips: ChipAllocation = { bull: 5, bear: 3, trend: 2 };
    expect(drawChipSlot(chips, 0.0)).toEqual({ slot: 0, analyst: 'bull', analystChipIndex: 0 });
    expect(drawChipSlot(chips, 0.49)).toEqual({ slot: 4, analyst: 'bull', analystChipIndex: 4 });
    expect(drawChipSlot(chips, 0.5)).toEqual({ slot: 5, analyst: 'bear', analystChipIndex: 0 });
    expect(drawChipSlot(chips, 0.79)).toEqual({ slot: 7, analyst: 'bear', analystChipIndex: 2 });
    expect(drawChipSlot(chips, 0.8)).toEqual({ slot: 8, analyst: 'trend', analystChipIndex: 0 });
    expect(drawChipSlot(chips, 0.99)).toEqual({ slot: 9, analyst: 'trend', analystChipIndex: 1 });
    expect(drawChipAnalyst(chips, 0.6)).toBe('bear');

    // Empirical check over 2,000 draws: expect ~50% bull, ~30% bear, ~20% trend
    const rng = mulberry32(123456);
    const counts = { bull: 0, bear: 0, trend: 0 };
    for (let i = 0; i < 2000; i += 1) {
      counts[drawChipAnalyst(chips, rng())] += 1;
    }
    expect(counts.bull / 2000).toBeCloseTo(0.5, 1);
    expect(counts.bear / 2000).toBeCloseTo(0.3, 1);
    expect(counts.trend / 2000).toBeCloseTo(0.2, 1);
  });
});

describe('Thm. 4.7: deterministic Round-1 strategies against greedy AI', () => {
  it('enforces R_T >= T/2 for every deterministic Round-1 strategy and T = 1..6', () => {
    const allInSplits = allChipSplits('all-in');

    for (let T = 1; T <= 6; T += 1) {
      // Enumerate all 3^T deterministic sequences of all-in choices
      const checkSubtree = (
        day: number,
        cumTeam: number,
        cumAnalysts: AnalystNumericMap,
        lastMove: MarketMove | null,
      ) => {
        if (day > T) {
          const regretTenths = computeRegretTenths(cumTeam, cumAnalysts);
          // R_T >= T/2  <=>  regretTenths >= 5 * T
          expect(regretTenths).toBeGreaterThanOrEqual(5 * T);
          return;
        }
        for (const chips of allInSplits) {
          const decision = chooseAiMarketMove({
            strategy: 'greedy',
            chips,
            day,
            totalDays: T,
            cumTeamLossTenths: cumTeam,
            cumAnalystLossesTenths: cumAnalysts,
            lastMarketMove: lastMove,
            mode: 'all-in',
          });
          const preds = getAllPredictions(lastMove);
          const losses = computeAnalystLossesTenths(preds, decision.move);
          checkSubtree(
            day + 1,
            cumTeam + computeTeamLossTenths(chips, losses),
            {
              bull: cumAnalysts.bull + losses.bull,
              bear: cumAnalysts.bear + losses.bear,
              trend: cumAnalysts.trend + losses.trend,
            },
            decision.move,
          );
        }
      };

      checkSubtree(1, 0, { bull: 0, bear: 0, trend: 0 }, null);
    }
  });
});

describe('Minimax adversary', () => {
  it('for T = 4, no sequence of chip splits gets the team below R_4 = 0.9', () => {
    const minimaxValTenths = computeMinimaxValueTenths(4, 'free');
    expect(minimaxValTenths).toBeGreaterThanOrEqual(9); // >= 0.9

    // Verify by actually playing an optimal team against chooseAiMarketMove('minimax')
    const splits = allChipSplits('free');
    const memo = new Map<string, number>();

    const bestTeamRegretAgainstMinimax = (
      day: number,
      cumTeam: number,
      cumAnalysts: AnalystNumericMap,
      lastMove: MarketMove | null,
    ): number => {
      if (day > 4) {
        return computeRegretTenths(cumTeam, cumAnalysts);
      }
      const key = `${day}|${cumTeam}|${cumAnalysts.bull}|${cumAnalysts.bear}|${cumAnalysts.trend}|${lastMove ?? 'n'}`;
      const hit = memo.get(key);
      if (hit !== undefined) {
        return hit;
      }

      let best = Infinity;
      for (const chips of splits) {
        const ai = chooseAiMarketMove({
          strategy: 'minimax',
          chips,
          day,
          totalDays: 4,
          cumTeamLossTenths: cumTeam,
          cumAnalystLossesTenths: cumAnalysts,
          lastMarketMove: lastMove,
          mode: 'free',
        });
        const preds = getAllPredictions(lastMove);
        const losses = computeAnalystLossesTenths(preds, ai.move);
        const val = bestTeamRegretAgainstMinimax(
          day + 1,
          cumTeam + computeTeamLossTenths(chips, losses),
          {
            bull: cumAnalysts.bull + losses.bull,
            bear: cumAnalysts.bear + losses.bear,
            trend: cumAnalysts.trend + losses.trend,
          },
          ai.move,
        );
        if (val < best) {
          best = val;
        }
      }
      memo.set(key, best);
      return best;
    };

    const actualMinRegret = bestTeamRegretAgainstMinimax(
      1,
      0,
      { bull: 0, bear: 0, trend: 0 },
      null,
    );
    expect(actualMinRegret).toBe(minimaxValTenths);
    expect(actualMinRegret).toBeGreaterThanOrEqual(9); // 0.9
  });
});

describe('Exponential weights (Hedge, Alg. 4.8)', () => {
  it('satisfies R_T <= sqrt((T/2)*ln(N)) + 1e-9 for all sequences for T <= 8', () => {
    for (let T = 1; T <= 8; T += 1) {
      const bound = computeRegretBound(T, HEDGE_N);
      const totalSeqs = 1 << T;
      for (let mask = 0; mask < totalSeqs; mask += 1) {
        let state = createInitialHedgeState(T);
        for (let step = 0; step < T; step += 1) {
          const move: MarketMove = (mask & (1 << step)) === 0 ? 'up' : 'down';
          state = stepHedge(state, move);
        }
        const finalRegret = state.history[state.history.length - 1]!.regret;
        expect(finalRegret).toBeLessThanOrEqual(bound + HEDGE_TOLERANCE);
      }
    }
  });

  it('satisfies regret bound on seeded random sequences for T = 1..8', () => {
    const rng = mulberry32(424242);
    for (let T = 1; T <= 8; T += 1) {
      const bound = computeRegretBound(T, HEDGE_N);
      for (let trial = 0; trial < 20; trial += 1) {
        let state = createInitialHedgeState(T);
        for (let d = 0; d < T; d += 1) {
          state = stepHedge(state, rng() < 0.5 ? 'up' : 'down');
        }
        const finalRegret = state.history[state.history.length - 1]!.regret;
        expect(finalRegret).toBeLessThanOrEqual(bound + HEDGE_TOLERANCE);
      }
    }
  });
});

describe('Session reducer, undo, and deterministic export/replay', () => {
  it('replays an exported session to reproduce exact scoreboard and Real Market state', () => {
    let state = createInitialSession(987654, createSyntheticInstruments());
    state = sessionReducer(state, {
      type: 'UPDATE_CONFIG',
      config: {
        daysPerRound: 2,
        teams: [
          { id: 'team-1', name: 'Alpha', marketMode: 'human' },
          { id: 'team-2', name: 'Beta', marketMode: 'ai' },
        ],
        enableRound3: true,
        round3MarketMode: 'human',
        enableRealMarket: true,
      },
    });
    state = sessionReducer(state, { type: 'START_GAME' });
    // Intro slide 0 -> 1 -> Round 1 Day 1
    state = sessionReducer(state, { type: 'NEXT_STEP' });
    state = sessionReducer(state, { type: 'NEXT_STEP' });
    expect(state.screen).toBe('day');
    expect(state.currentRound).toBe(1);

    // Round 1: 2 days x 2 teams
    const r1Splits: ChipAllocation[] = [
      { bull: 10, bear: 0, trend: 0 },
      { bull: 0, bear: 10, trend: 0 },
      { bull: 0, bear: 0, trend: 10 },
      { bull: 10, bear: 0, trend: 0 },
    ];
    let turnIdx = 0;
    while (state.screen === 'day' && state.currentRound === 1) {
      state = sessionReducer(state, { type: 'LOCK_CHIPS', chips: r1Splits[turnIdx]! });
      // Test undo of market move on first turn
      if (turnIdx === 0) {
        state = sessionReducer(state, { type: 'MARKET_MOVE', move: 'up' });
        state = sessionReducer(state, { type: 'UNDO' });
        expect(state.turnPhase).toBe('market-move');
      }
      state = sessionReducer(state, {
        type: 'MARKET_MOVE',
        move: turnIdx % 2 === 0 ? 'down' : 'up',
      });
      state = sessionReducer(state, { type: 'NEXT_STEP' });
      turnIdx += 1;
    }

    expect(state.screen).toBe('round-summary');
    // Proceed to Round 2
    state = sessionReducer(state, { type: 'NEXT_STEP' });
    expect(state.screen).toBe('day');
    expect(state.currentRound).toBe(2);

    // Round 2: 2 days x 2 teams
    while (state.screen === 'day' && state.currentRound === 2) {
      state = sessionReducer(state, {
        type: 'LOCK_CHIPS',
        chips: { bull: 4, bear: 3, trend: 3 },
      });
      state = sessionReducer(state, { type: 'MARKET_MOVE', move: 'up' });
      state = sessionReducer(state, { type: 'NEXT_STEP' });
    }

    expect(state.screen).toBe('round-summary');
    // Proceed to Round 3 (Hedge)
    state = sessionReducer(state, { type: 'NEXT_STEP' });
    expect(state.screen).toBe('hedge');
    state = sessionReducer(state, { type: 'HEDGE_MARKET_MOVE', move: 'down' });
    state = sessionReducer(state, { type: 'NEXT_STEP' });
    state = sessionReducer(state, { type: 'HEDGE_MARKET_MOVE', move: 'up' });
    state = sessionReducer(state, { type: 'NEXT_STEP' });
    expect(state.screen).toBe('round-summary');

    // Proceed to Real Market
    state = sessionReducer(state, { type: 'NEXT_STEP' });
    expect(state.screen).toBe('real-market');
    state = sessionReducer(state, { type: 'SET_REAL_MARKET_INSTRUMENT', index: 1 });
    state = sessionReducer(state, { type: 'SET_REAL_MARKET_DAY', day: 25 });

    // Export and replay
    const exported = exportSessionJson(state);
    const replayed = replaySessionExport(exported);

    expect(replayed.screen).toBe(state.screen);
    expect(replayed.realMarketIndex).toBe(1);
    expect(replayed.realMarketDays[1]).toBe(25);
    expect(getScoreboardRows(replayed, 1)).toEqual(getScoreboardRows(state, 1));
    expect(getScoreboardRows(replayed, 2)).toEqual(getScoreboardRows(state, 2));
    expect(getScoreboardRows(replayed, 3)).toEqual(getScoreboardRows(state, 3));
    expect(replayed.round2).toEqual(state.round2);
    expect(replayed.round3).toEqual(state.round3);

    const csv = exportScoreboardCsv(replayed);
    expect(csv).toContain('Alpha');
    expect(csv).toContain('Algorithm (Exp. Weights)');
  });

  it('supports jumping directly from Setup to Real Market Replay and back', () => {
    let state = createInitialSession(1111, []);
    // No-op when no instruments are loaded
    state = sessionReducer(state, { type: 'JUMP_TO_REAL_MARKET' });
    expect(state.screen).toBe('setup');

    state = sessionReducer(state, {
      type: 'SET_INSTRUMENTS',
      instruments: createSyntheticInstruments(),
    });
    state = sessionReducer(state, { type: 'JUMP_TO_REAL_MARKET', instrumentIndex: 1 });
    expect(state.screen).toBe('real-market');
    expect(state.realMarketIndex).toBe(1);

    state = sessionReducer(state, { type: 'GO_TO_SETUP' });
    expect(state.screen).toBe('setup');
  });
});
