export type AnalystId = 'bull' | 'bear' | 'trend';

export const ANALYST_IDS: readonly AnalystId[] = ['bull', 'bear', 'trend'] as const;

export type MarketMove = 'up' | 'down';

export type MarketMode = 'human' | 'ai';

export type AiStrategy = 'greedy' | 'regret' | 'minimax';

export type RoundNumber = 1 | 2 | 3;

export type AllocationMode = 'all-in' | 'free';

export type ChipAllocation = Record<AnalystId, number>;

export type AnalystNumericMap = Record<AnalystId, number>;

export interface TeamConfig {
  id: string;
  name: string;
  marketMode: MarketMode;
}

export interface GameConfig {
  teams: TeamConfig[];
  daysPerRound: number;
  round1AiStrategy: AiStrategy;
  round2AiStrategy: AiStrategy;
  enableRound3: boolean;
  round3MarketMode: MarketMode;
  round3AiStrategy: AiStrategy;
  enableRealMarket: boolean;
  seed: number;
}

export interface TeamDayRecord {
  day: number;
  predictions: Record<AnalystId, MarketMove>;
  chips: ChipAllocation;
  marketMove: MarketMove;
  marketReason?: string;
  analystLossesTenths: AnalystNumericMap;
  teamLossTenths: number;
  cumTeamLossTenths: number;
  cumAnalystLossesTenths: AnalystNumericMap;
  bestAnalystLossTenths: number;
  regretTenths: number;
  drawnAnalyst?: AnalystId;
  drawnChipIndex?: number;
}

export interface TeamRoundState {
  teamId: string;
  history: TeamDayRecord[];
  cumTeamLossTenths: number;
  cumAnalystLossesTenths: AnalystNumericMap;
  lastMarketMove: MarketMove | null;
}

export interface HedgeDayRecord {
  day: number;
  predictions: Record<AnalystId, MarketMove>;
  weightsBefore: AnalystNumericMap;
  probs: AnalystNumericMap;
  marketMove: MarketMove;
  marketReason?: string;
  analystLosses: AnalystNumericMap;
  expectedLoss: number;
  cumLoss: number;
  cumAnalystLosses: AnalystNumericMap;
  bestAnalystLoss: number;
  regret: number;
  weightsAfter: AnalystNumericMap;
  probsAfter: AnalystNumericMap;
}

export interface HedgeRunState {
  totalDays: number;
  eta: number;
  bound: number;
  weights: AnalystNumericMap;
  probs: AnalystNumericMap;
  history: HedgeDayRecord[];
  cumLoss: number;
  cumAnalystLosses: AnalystNumericMap;
  lastMarketMove: MarketMove | null;
}

export interface PricePoint {
  date: string;
  close: number;
}

export interface InstrumentConfig {
  id: string;
  name: string;
  identifier?: string;
  currency: string;
  source: string;
  isSynthetic: boolean;
  points: PricePoint[];
}

export interface RealMarketStep {
  day: number;
  date: string;
  prevDate: string;
  close: number;
  prevClose: number;
  marketMove: MarketMove;
  predictions: Record<AnalystId, MarketMove>;
  probsBefore: AnalystNumericMap;
  probsAfter: AnalystNumericMap;
  analystLosses: AnalystNumericMap;
  expectedLoss: number;
  cumLoss: number;
  cumAnalystLosses: AnalystNumericMap;
  bestAnalystLoss: number;
  regret: number;
}

export interface RealMarketSeriesResult {
  instrument: InstrumentConfig;
  startDate: string;
  endDate: string;
  totalDays: number;
  skippedDays: number;
  upDays: number;
  downDays: number;
  eta: number;
  bound: number;
  steps: RealMarketStep[];
  initialProbs: AnalystNumericMap;
  finalProbs: AnalystNumericMap;
  finalLoss: number;
  finalAnalystLosses: AnalystNumericMap;
  bestAnalyst: AnalystId;
  bestAnalystLoss: number;
  finalRegret: number;
}

export type ScreenId =
  'setup' | 'intro' | 'day' | 'round-summary' | 'hedge' | 'real-market' | 'debrief' | 'end';

export type TurnPhase = 'place-chips' | 'market-move' | 'day-result';

export interface ScoreboardRow {
  id: string;
  name: string;
  isAlgorithm: boolean;
  teamLoss: number;
  bullLoss: number;
  bearLoss: number;
  trendLoss: number;
  bestAnalystLoss: number;
  regret: number;
  regretSeries: number[];
  isWinner: boolean;
  bound?: number;
}

export type GameAction =
  | { type: 'UPDATE_CONFIG'; config: Partial<GameConfig> }
  | { type: 'SET_INSTRUMENTS'; instruments: InstrumentConfig[] }
  | { type: 'START_GAME' }
  | { type: 'JUMP_TO_REAL_MARKET'; instrumentIndex?: number }
  | { type: 'GO_TO_SETUP' }
  | { type: 'NEXT_STEP' }
  | { type: 'PREV_STEP' }
  | { type: 'SELECT_ANALYST'; analyst: AnalystId }
  | { type: 'ADD_CHIP'; analyst: AnalystId }
  | { type: 'REMOVE_CHIP'; analyst: AnalystId }
  | { type: 'REMOVE_LAST_CHIP' }
  | { type: 'ALL_IN_ANALYST'; analyst: AnalystId }
  | { type: 'SET_DRAFT_CHIPS'; chips: ChipAllocation }
  | { type: 'CLEAR_DRAFT_CHIPS' }
  | { type: 'LOCK_CHIPS'; chips?: ChipAllocation }
  | { type: 'MARKET_MOVE'; move: MarketMove; reason?: string }
  | { type: 'HEDGE_MARKET_MOVE'; move: MarketMove; reason?: string }
  | { type: 'SET_REAL_MARKET_INSTRUMENT'; index: number }
  | { type: 'SET_REAL_MARKET_DAY'; day: number }
  | { type: 'REVEAL_DEBRIEF'; index: number }
  | { type: 'GO_TO_DEBRIEF'; index: number }
  | { type: 'UNDO' }
  | { type: 'RESET_SESSION'; seed?: number };

export interface SessionState {
  initialSeed: number;
  initialInstruments: InstrumentConfig[];
  config: GameConfig;
  screen: ScreenId;
  introSlide: 0 | 1;
  currentRound: RoundNumber;
  currentDay: number;
  currentTeamIndex: number;
  turnPhase: TurnPhase;
  draftChips: ChipAllocation;
  draftChipOrder: AnalystId[];
  selectedAnalyst: AnalystId;
  round1: Record<string, TeamRoundState>;
  round2: Record<string, TeamRoundState>;
  round3: HedgeRunState;
  round3Phase: 'market-move' | 'day-result' | 'done';
  instruments: InstrumentConfig[];
  realMarketIndex: number;
  realMarketDays: number[];
  debriefIndex: number;
  debriefRevealed: boolean[];
  rngStep: number;
  actionLog: GameAction[];
}

export interface SessionExport {
  version: 1;
  exportedAt: string;
  seed: number;
  initialInstruments: InstrumentConfig[];
  actionLog: GameAction[];
}
