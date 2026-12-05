import { getAllPredictions } from './analysts';
import { createInitialHedgeState, HEDGE_TOLERANCE, stepHedge } from './hedge';
import { drawChipSlot, generateRandomSeed, seededRandomAt } from './rng';
import {
  computeAnalystLossesTenths,
  computeBestAnalystLossTenths,
  computeRegretTenths,
  computeTeamLossTenths,
  emptyAnalystMap,
  emptyChips,
  sumChips,
  TOTAL_CHIPS,
  validateChips,
} from './scoring';
import type {
  AllocationMode,
  AnalystId,
  ChipAllocation,
  GameAction,
  GameConfig,
  InstrumentConfig,
  RoundNumber,
  ScoreboardRow,
  SessionExport,
  SessionState,
  TeamConfig,
  TeamDayRecord,
  TeamRoundState,
} from './types';

export const MIN_TEAMS = 1;
export const MAX_TEAMS = 8;
export const MIN_DAYS = 2;
export const MAX_DAYS = 8;

const DEFAULT_TEAM_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export function createDefaultTeam(index: number, marketMode: 'human' | 'ai' = 'human'): TeamConfig {
  const letter = DEFAULT_TEAM_LETTERS[index] ?? String(index + 1);
  return {
    id: `team-${index + 1}`,
    name: `Team ${letter}`,
    marketMode,
  };
}

export function createDefaultConfig(seed?: number): GameConfig {
  return {
    teams: [createDefaultTeam(0, 'human'), createDefaultTeam(1, 'human')],
    daysPerRound: 4,
    round1AiStrategy: 'greedy',
    round2AiStrategy: 'minimax',
    enableRound3: true,
    round3MarketMode: 'human',
    round3AiStrategy: 'greedy',
    enableRealMarket: true,
    seed: seed !== undefined ? seed >>> 0 : generateRandomSeed(),
  };
}

function createTeamRoundMap(teams: TeamConfig[]): Record<string, TeamRoundState> {
  const map: Record<string, TeamRoundState> = {};
  for (const team of teams) {
    map[team.id] = {
      teamId: team.id,
      history: [],
      cumTeamLossTenths: 0,
      cumAnalystLossesTenths: emptyAnalystMap(),
      lastMarketMove: null,
    };
  }
  return map;
}

export function createInitialSession(
  seed?: number,
  instruments?: InstrumentConfig[],
): SessionState {
  const resolvedSeed = seed !== undefined ? seed >>> 0 : generateRandomSeed();
  const resolvedInstruments = instruments ?? [];
  const config = createDefaultConfig(resolvedSeed);
  return {
    initialSeed: resolvedSeed,
    initialInstruments: resolvedInstruments,
    config,
    screen: 'setup',
    introSlide: 0,
    currentRound: 1,
    currentDay: 1,
    currentTeamIndex: 0,
    turnPhase: 'place-chips',
    draftChips: emptyChips(),
    draftChipOrder: [],
    selectedAnalyst: 'bull',
    round1: createTeamRoundMap(config.teams),
    round2: createTeamRoundMap(config.teams),
    round3: createInitialHedgeState(config.daysPerRound),
    round3Phase: 'market-move',
    instruments: resolvedInstruments,
    realMarketIndex: 0,
    realMarketDays: resolvedInstruments.map(() => 0),
    debriefIndex: 0,
    debriefRevealed: [false, false, false, false],
    rngStep: 0,
    actionLog: [],
  };
}

export function getAllocationMode(round: RoundNumber): AllocationMode {
  return round === 1 ? 'all-in' : 'free';
}

export function getActiveTeam(state: SessionState): TeamConfig | undefined {
  return state.config.teams[state.currentTeamIndex];
}

export function getActiveTeamRoundState(state: SessionState): TeamRoundState | undefined {
  const team = getActiveTeam(state);
  if (!team) {
    return undefined;
  }
  return state.currentRound === 1 ? state.round1[team.id] : state.round2[team.id];
}

function buildChipOrderFromAllocation(chips: ChipAllocation): AnalystId[] {
  const order: AnalystId[] = [];
  for (let i = 0; i < chips.bull; i += 1) order.push('bull');
  for (let i = 0; i < chips.bear; i += 1) order.push('bear');
  for (let i = 0; i < chips.trend; i += 1) order.push('trend');
  return order;
}

const EPHEMERAL_ACTIONS = new Set<GameAction['type']>([
  'SELECT_ANALYST',
  'ADD_CHIP',
  'REMOVE_CHIP',
  'REMOVE_LAST_CHIP',
  'ALL_IN_ANALYST',
  'SET_DRAFT_CHIPS',
  'CLEAR_DRAFT_CHIPS',
]);

function applyAction(state: SessionState, action: GameAction): SessionState {
  switch (action.type) {
    case 'UPDATE_CONFIG': {
      const nextDays =
        action.config.daysPerRound !== undefined
          ? Math.min(MAX_DAYS, Math.max(MIN_DAYS, Math.round(action.config.daysPerRound)))
          : state.config.daysPerRound;
      const nextTeams =
        action.config.teams !== undefined
          ? action.config.teams.slice(0, MAX_TEAMS)
          : state.config.teams;
      const safeTeams = nextTeams.length >= MIN_TEAMS ? nextTeams : [createDefaultTeam(0)];
      const nextSeed =
        action.config.seed !== undefined ? action.config.seed >>> 0 : state.config.seed;

      const nextConfig: GameConfig = {
        ...state.config,
        ...action.config,
        teams: safeTeams,
        daysPerRound: nextDays,
        seed: nextSeed,
      };

      return {
        ...state,
        config: nextConfig,
        round1: createTeamRoundMap(nextConfig.teams),
        round2: createTeamRoundMap(nextConfig.teams),
        round3: createInitialHedgeState(nextConfig.daysPerRound),
      };
    }

    case 'SET_INSTRUMENTS': {
      const limited = action.instruments.slice(0, 3);
      return {
        ...state,
        instruments: limited,
        realMarketIndex: Math.min(state.realMarketIndex, Math.max(0, limited.length - 1)),
        realMarketDays: limited.map(() => 0),
      };
    }

    case 'START_GAME': {
      return {
        ...state,
        screen: 'intro',
        introSlide: 0,
        currentRound: 1,
        currentDay: 1,
        currentTeamIndex: 0,
        turnPhase: 'place-chips',
        draftChips: emptyChips(),
        draftChipOrder: [],
        selectedAnalyst: 'bull',
        round1: createTeamRoundMap(state.config.teams),
        round2: createTeamRoundMap(state.config.teams),
        round3: createInitialHedgeState(state.config.daysPerRound),
        round3Phase: 'market-move',
        realMarketIndex: 0,
        realMarketDays: state.instruments.map(() => 0),
        debriefIndex: 0,
        debriefRevealed: [false, false, false, false],
        rngStep: 0,
      };
    }

    case 'SELECT_ANALYST': {
      return {
        ...state,
        selectedAnalyst: action.analyst,
      };
    }

    case 'ADD_CHIP': {
      if (state.screen !== 'day' || state.turnPhase !== 'place-chips') {
        return state;
      }
      const mode = getAllocationMode(state.currentRound);
      if (mode === 'all-in') {
        const nextChips: ChipAllocation = { bull: 0, bear: 0, trend: 0 };
        nextChips[action.analyst] = TOTAL_CHIPS;
        return {
          ...state,
          selectedAnalyst: action.analyst,
          draftChips: nextChips,
          draftChipOrder: buildChipOrderFromAllocation(nextChips),
        };
      }
      if (sumChips(state.draftChips) >= TOTAL_CHIPS) {
        return { ...state, selectedAnalyst: action.analyst };
      }
      const nextChips: ChipAllocation = {
        ...state.draftChips,
        [action.analyst]: state.draftChips[action.analyst] + 1,
      };
      return {
        ...state,
        selectedAnalyst: action.analyst,
        draftChips: nextChips,
        draftChipOrder: [...state.draftChipOrder, action.analyst],
      };
    }

    case 'REMOVE_CHIP': {
      if (state.screen !== 'day' || state.turnPhase !== 'place-chips') {
        return state;
      }
      const mode = getAllocationMode(state.currentRound);
      if (mode === 'all-in') {
        return {
          ...state,
          draftChips: emptyChips(),
          draftChipOrder: [],
        };
      }
      if (state.draftChips[action.analyst] <= 0) {
        return state;
      }
      const nextChips: ChipAllocation = {
        ...state.draftChips,
        [action.analyst]: state.draftChips[action.analyst] - 1,
      };
      const nextOrder = [...state.draftChipOrder];
      const lastIdx = nextOrder.lastIndexOf(action.analyst);
      if (lastIdx !== -1) {
        nextOrder.splice(lastIdx, 1);
      }
      return {
        ...state,
        draftChips: nextChips,
        draftChipOrder: nextOrder,
      };
    }

    case 'REMOVE_LAST_CHIP': {
      if (state.screen !== 'day' || state.turnPhase !== 'place-chips') {
        return state;
      }
      const mode = getAllocationMode(state.currentRound);
      if (mode === 'all-in') {
        return {
          ...state,
          draftChips: emptyChips(),
          draftChipOrder: [],
        };
      }
      if (state.draftChipOrder.length === 0) {
        return state;
      }
      const nextOrder = [...state.draftChipOrder];
      const removed = nextOrder.pop()!;
      const nextChips: ChipAllocation = {
        ...state.draftChips,
        [removed]: Math.max(0, state.draftChips[removed] - 1),
      };
      return {
        ...state,
        draftChips: nextChips,
        draftChipOrder: nextOrder,
      };
    }

    case 'ALL_IN_ANALYST': {
      if (state.screen !== 'day' || state.turnPhase !== 'place-chips') {
        return state;
      }
      const nextChips: ChipAllocation = { bull: 0, bear: 0, trend: 0 };
      nextChips[action.analyst] = TOTAL_CHIPS;
      return {
        ...state,
        selectedAnalyst: action.analyst,
        draftChips: nextChips,
        draftChipOrder: buildChipOrderFromAllocation(nextChips),
      };
    }

    case 'SET_DRAFT_CHIPS': {
      if (state.screen !== 'day' || state.turnPhase !== 'place-chips') {
        return state;
      }
      return {
        ...state,
        draftChips: { ...action.chips },
        draftChipOrder: buildChipOrderFromAllocation(action.chips),
      };
    }

    case 'CLEAR_DRAFT_CHIPS': {
      if (state.screen !== 'day' || state.turnPhase !== 'place-chips') {
        return state;
      }
      return {
        ...state,
        draftChips: emptyChips(),
        draftChipOrder: [],
      };
    }

    case 'LOCK_CHIPS': {
      if (state.screen !== 'day' || state.turnPhase !== 'place-chips') {
        return state;
      }
      const chipsToLock = action.chips ? { ...action.chips } : { ...state.draftChips };
      const mode = getAllocationMode(state.currentRound);
      const check = validateChips(chipsToLock, mode);
      if (!check.valid) {
        return state;
      }
      return {
        ...state,
        draftChips: chipsToLock,
        draftChipOrder: buildChipOrderFromAllocation(chipsToLock),
        turnPhase: 'market-move',
      };
    }

    case 'MARKET_MOVE': {
      if (state.screen !== 'day' || state.turnPhase !== 'market-move') {
        return state;
      }
      const team = getActiveTeam(state);
      const roundState = getActiveTeamRoundState(state);
      if (!team || !roundState) {
        return state;
      }

      const predictions = getAllPredictions(roundState.lastMarketMove);
      const analystLossesTenths = computeAnalystLossesTenths(predictions, action.move);
      const teamLossTenths = computeTeamLossTenths(state.draftChips, analystLossesTenths);
      const cumTeamLossTenths = roundState.cumTeamLossTenths + teamLossTenths;
      const cumAnalystLossesTenths = {
        bull: roundState.cumAnalystLossesTenths.bull + analystLossesTenths.bull,
        bear: roundState.cumAnalystLossesTenths.bear + analystLossesTenths.bear,
        trend: roundState.cumAnalystLossesTenths.trend + analystLossesTenths.trend,
      };
      const bestAnalystLossTenths = computeBestAnalystLossTenths(cumAnalystLossesTenths);
      const regretTenths = computeRegretTenths(cumTeamLossTenths, cumAnalystLossesTenths);

      let drawnAnalyst: AnalystId | undefined;
      let drawnChipIndex: number | undefined;
      let nextRngStep = state.rngStep;
      if (state.currentRound === 2) {
        const u = seededRandomAt(state.config.seed, state.rngStep);
        const drawn = drawChipSlot(state.draftChips, u);
        drawnAnalyst = drawn.analyst;
        drawnChipIndex = drawn.slot;
        nextRngStep += 1;
      }

      const record: TeamDayRecord = {
        day: state.currentDay,
        predictions,
        chips: { ...state.draftChips },
        marketMove: action.move,
        marketReason: action.reason,
        analystLossesTenths,
        teamLossTenths,
        cumTeamLossTenths,
        cumAnalystLossesTenths,
        bestAnalystLossTenths,
        regretTenths,
        drawnAnalyst,
        drawnChipIndex,
      };

      const updatedTeamRound: TeamRoundState = {
        ...roundState,
        history: [...roundState.history, record],
        cumTeamLossTenths,
        cumAnalystLossesTenths,
        lastMarketMove: action.move,
      };

      const nextState: SessionState = {
        ...state,
        turnPhase: 'day-result',
        rngStep: nextRngStep,
      };

      if (state.currentRound === 1) {
        nextState.round1 = { ...state.round1, [team.id]: updatedTeamRound };
      } else {
        nextState.round2 = { ...state.round2, [team.id]: updatedTeamRound };
      }

      return nextState;
    }

    case 'HEDGE_MARKET_MOVE': {
      if (state.screen !== 'hedge' || state.round3Phase !== 'market-move') {
        return state;
      }
      if (state.round3.history.length >= state.round3.totalDays) {
        return state;
      }
      const nextHedge = stepHedge(state.round3, action.move, action.reason);
      const isDone = nextHedge.history.length >= nextHedge.totalDays;
      return {
        ...state,
        round3: nextHedge,
        round3Phase: isDone ? 'done' : 'day-result',
      };
    }

    case 'SET_REAL_MARKET_INSTRUMENT': {
      if (action.index < 0 || action.index >= state.instruments.length) {
        return state;
      }
      return {
        ...state,
        realMarketIndex: action.index,
      };
    }

    case 'SET_REAL_MARKET_DAY': {
      const idx = state.realMarketIndex;
      const nextDays = [...state.realMarketDays];
      nextDays[idx] = Math.max(0, action.day);
      return {
        ...state,
        realMarketDays: nextDays,
      };
    }

    case 'REVEAL_DEBRIEF': {
      if (action.index < 0 || action.index >= state.debriefRevealed.length) {
        return state;
      }
      const nextRevealed = [...state.debriefRevealed];
      nextRevealed[action.index] = true;
      return {
        ...state,
        debriefRevealed: nextRevealed,
      };
    }

    case 'GO_TO_DEBRIEF': {
      if (action.index < 0 || action.index >= state.debriefRevealed.length) {
        return state;
      }
      return {
        ...state,
        debriefIndex: action.index,
      };
    }

    case 'NEXT_STEP': {
      switch (state.screen) {
        case 'setup':
          return applyAction(state, { type: 'START_GAME' });

        case 'intro':
          if (state.introSlide === 0) {
            return { ...state, introSlide: 1 };
          }
          return {
            ...state,
            screen: 'day',
            currentRound: 1,
            currentDay: 1,
            currentTeamIndex: 0,
            turnPhase: 'place-chips',
            draftChips: emptyChips(),
            draftChipOrder: [],
          };

        case 'day': {
          if (state.turnPhase !== 'day-result') {
            return state;
          }
          const isLastTeam = state.currentTeamIndex >= state.config.teams.length - 1;
          if (!isLastTeam) {
            return {
              ...state,
              currentTeamIndex: state.currentTeamIndex + 1,
              turnPhase: 'place-chips',
              draftChips: emptyChips(),
              draftChipOrder: [],
            };
          }
          const isLastDay = state.currentDay >= state.config.daysPerRound;
          if (!isLastDay) {
            return {
              ...state,
              currentDay: state.currentDay + 1,
              currentTeamIndex: 0,
              turnPhase: 'place-chips',
              draftChips: emptyChips(),
              draftChipOrder: [],
            };
          }
          return {
            ...state,
            screen: 'round-summary',
            draftChips: emptyChips(),
            draftChipOrder: [],
          };
        }

        case 'round-summary': {
          if (state.currentRound === 1) {
            return {
              ...state,
              screen: 'day',
              currentRound: 2,
              currentDay: 1,
              currentTeamIndex: 0,
              turnPhase: 'place-chips',
              draftChips: emptyChips(),
              draftChipOrder: [],
            };
          }
          if (state.currentRound === 2) {
            if (state.config.enableRound3) {
              return {
                ...state,
                screen: 'hedge',
                currentRound: 3,
                currentDay: 1,
                round3: createInitialHedgeState(state.config.daysPerRound),
                round3Phase: 'market-move',
              };
            }
            if (state.config.enableRealMarket && state.instruments.length > 0) {
              return { ...state, screen: 'real-market' };
            }
            return { ...state, screen: 'debrief', debriefIndex: 0 };
          }
          // Round 3 summary -> Real Market or Debrief
          if (state.config.enableRealMarket && state.instruments.length > 0) {
            return { ...state, screen: 'real-market' };
          }
          return { ...state, screen: 'debrief', debriefIndex: 0 };
        }

        case 'hedge': {
          if (state.round3Phase === 'day-result') {
            return {
              ...state,
              currentDay: state.round3.history.length + 1,
              round3Phase: 'market-move',
            };
          }
          if (state.round3Phase === 'done') {
            return {
              ...state,
              screen: 'round-summary',
              currentRound: 3,
            };
          }
          return state;
        }

        case 'real-market':
          return { ...state, screen: 'debrief', debriefIndex: 0 };

        case 'debrief': {
          if (!state.debriefRevealed[state.debriefIndex]) {
            const nextRevealed = [...state.debriefRevealed];
            nextRevealed[state.debriefIndex] = true;
            return { ...state, debriefRevealed: nextRevealed };
          }
          if (state.debriefIndex < state.debriefRevealed.length - 1) {
            return { ...state, debriefIndex: state.debriefIndex + 1 };
          }
          return { ...state, screen: 'end' };
        }

        case 'end':
          return state;
      }
      break;
    }

    case 'PREV_STEP': {
      switch (state.screen) {
        case 'intro':
          if (state.introSlide === 1) {
            return { ...state, introSlide: 0 };
          }
          return { ...state, screen: 'setup' };
        case 'debrief':
          if (state.debriefIndex > 0) {
            return { ...state, debriefIndex: state.debriefIndex - 1 };
          }
          if (state.config.enableRealMarket && state.instruments.length > 0) {
            return { ...state, screen: 'real-market' };
          }
          return { ...state, screen: 'round-summary' };
        case 'end':
          return {
            ...state,
            screen: 'debrief',
            debriefIndex: state.debriefRevealed.length - 1,
          };
        default:
          return state;
      }
    }

    case 'RESET_SESSION':
      return createInitialSession(action.seed, state.instruments);

    case 'JUMP_TO_REAL_MARKET': {
      if (state.instruments.length === 0) {
        return state;
      }
      const clampedIdx = Math.max(
        0,
        Math.min(state.instruments.length - 1, action.instrumentIndex ?? state.realMarketIndex),
      );
      const nextDays = state.instruments.map((_, i) => state.realMarketDays[i] ?? 0);
      return {
        ...state,
        screen: 'real-market',
        realMarketIndex: clampedIdx,
        realMarketDays: nextDays,
      };
    }

    case 'GO_TO_SETUP': {
      if (state.screen === 'setup') {
        return state;
      }
      return {
        ...state,
        screen: 'setup',
      };
    }

    case 'UNDO':
      return state;
  }

  return state;
}

function replayActionsFromBase(
  initialSeed: number,
  initialInstruments: InstrumentConfig[],
  actions: GameAction[],
): SessionState {
  let current = createInitialSession(initialSeed, initialInstruments);
  for (const act of actions) {
    if (act.type === 'RESET_SESSION') {
      current = createInitialSession(act.seed, current.instruments);
      continue;
    }
    const next = applyAction(current, act);
    if (next !== current) {
      current = {
        ...next,
        actionLog: EPHEMERAL_ACTIONS.has(act.type)
          ? current.actionLog
          : [...current.actionLog, act],
      };
    }
  }
  return current;
}

export function sessionReducer(state: SessionState, action: GameAction): SessionState {
  if (action.type === 'RESET_SESSION') {
    return createInitialSession(action.seed, state.instruments);
  }

  if (action.type === 'UNDO') {
    if (state.actionLog.length === 0) {
      return state;
    }
    const trimmed = state.actionLog.slice(0, -1);
    return replayActionsFromBase(state.initialSeed, state.initialInstruments, trimmed);
  }

  // Record explicit chips in LOCK_CHIPS so replaying without ephemeral chip clicks reproduces state identically
  const normalizedAction: GameAction =
    action.type === 'LOCK_CHIPS' && !action.chips
      ? { type: 'LOCK_CHIPS', chips: { ...state.draftChips } }
      : action;

  const next = applyAction(state, normalizedAction);
  if (next === state) {
    return state;
  }

  if (EPHEMERAL_ACTIONS.has(normalizedAction.type)) {
    return next;
  }

  return {
    ...next,
    actionLog: [...state.actionLog, normalizedAction],
  };
}

export function exportSessionJson(state: SessionState): SessionExport {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    seed: state.initialSeed,
    initialInstruments: state.initialInstruments,
    actionLog: state.actionLog,
  };
}

export function replaySessionExport(data: SessionExport): SessionState {
  return replayActionsFromBase(data.seed, data.initialInstruments, data.actionLog);
}

export function getScoreboardRows(state: SessionState, round: RoundNumber): ScoreboardRow[] {
  const rows: ScoreboardRow[] = [];

  if (round === 1 || round === 2) {
    const roundMap = round === 1 ? state.round1 : state.round2;
    for (const team of state.config.teams) {
      const tr = roundMap[team.id];
      if (!tr) continue;
      const bestTenths = computeBestAnalystLossTenths(tr.cumAnalystLossesTenths);
      const regretTenths = computeRegretTenths(tr.cumTeamLossTenths, tr.cumAnalystLossesTenths);
      rows.push({
        id: team.id,
        name: team.name,
        isAlgorithm: false,
        teamLoss: tr.cumTeamLossTenths / 10,
        bullLoss: tr.cumAnalystLossesTenths.bull / 10,
        bearLoss: tr.cumAnalystLossesTenths.bear / 10,
        trendLoss: tr.cumAnalystLossesTenths.trend / 10,
        bestAnalystLoss: bestTenths / 10,
        regret: regretTenths / 10,
        regretSeries: tr.history.map((h) => h.regretTenths / 10),
        isWinner: false,
      });
    }
  } else {
    // Round 3 scoreboard: includes Round 2 team rows for comparison plus the separate Algorithm row
    for (const team of state.config.teams) {
      const tr = state.round2[team.id];
      if (!tr || tr.history.length === 0) continue;
      const bestTenths = computeBestAnalystLossTenths(tr.cumAnalystLossesTenths);
      const regretTenths = computeRegretTenths(tr.cumTeamLossTenths, tr.cumAnalystLossesTenths);
      rows.push({
        id: team.id,
        name: team.name,
        isAlgorithm: false,
        teamLoss: tr.cumTeamLossTenths / 10,
        bullLoss: tr.cumAnalystLossesTenths.bull / 10,
        bearLoss: tr.cumAnalystLossesTenths.bear / 10,
        trendLoss: tr.cumAnalystLossesTenths.trend / 10,
        bestAnalystLoss: bestTenths / 10,
        regret: regretTenths / 10,
        regretSeries: tr.history.map((h) => h.regretTenths / 10),
        isWinner: false,
      });
    }

    const h = state.round3;
    if (h.history.length > 0) {
      const bestExpert = Math.min(
        h.cumAnalystLosses.bull,
        h.cumAnalystLosses.bear,
        h.cumAnalystLosses.trend,
      );
      const regret = h.cumLoss - bestExpert;
      rows.push({
        id: 'algorithm',
        name: 'Algorithm (Exp. Weights)',
        isAlgorithm: true,
        teamLoss: h.cumLoss,
        bullLoss: h.cumAnalystLosses.bull,
        bearLoss: h.cumAnalystLosses.bear,
        trendLoss: h.cumAnalystLosses.trend,
        bestAnalystLoss: bestExpert,
        regret,
        regretSeries: h.history.map((rec) => rec.regret),
        isWinner: false,
        bound: h.bound,
      });
    }
  }

  rows.sort((a, b) => {
    if (Math.abs(a.regret - b.regret) > HEDGE_TOLERANCE) {
      return a.regret - b.regret;
    }
    if (Math.abs(a.teamLoss - b.teamLoss) > HEDGE_TOLERANCE) {
      return a.teamLoss - b.teamLoss;
    }
    return a.name.localeCompare(b.name);
  });

  if (rows.length > 0) {
    const minRegret = rows[0]!.regret;
    for (const row of rows) {
      if (Math.abs(row.regret - minRegret) <= HEDGE_TOLERANCE) {
        row.isWinner = true;
      }
    }
  }

  return rows;
}

function csvCell(value: string | number): string {
  const s = String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportScoreboardCsv(state: SessionState): string {
  const lines: string[] = [
    'round,entry,type,team_loss,bull_loss,bear_loss,trend_loss,best_analyst_loss,regret,winner',
  ];

  const appendRound = (roundLabel: string, rows: ScoreboardRow[]) => {
    for (const row of rows) {
      const fmt = (v: number) => (row.isAlgorithm ? v.toFixed(3) : v.toFixed(1));
      lines.push(
        [
          csvCell(roundLabel),
          csvCell(row.name),
          csvCell(row.isAlgorithm ? 'algorithm' : 'team'),
          fmt(row.teamLoss),
          fmt(row.bullLoss),
          fmt(row.bearLoss),
          fmt(row.trendLoss),
          fmt(row.bestAnalystLoss),
          fmt(row.regret),
          row.isWinner ? 'yes' : 'no',
        ].join(','),
      );
    }
  };

  appendRound('Round 1 (All In)', getScoreboardRows(state, 1));
  appendRound('Round 2 (Diversify)', getScoreboardRows(state, 2));

  if (state.config.enableRound3 && state.round3.history.length > 0) {
    const algOnly = getScoreboardRows(state, 3).filter((r) => r.isAlgorithm);
    appendRound('Round 3 (Algorithm)', algOnly);
  }

  return `${lines.join('\n')}\n`;
}
