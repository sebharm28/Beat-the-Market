import {
  computeBestAnalystLossTenths,
  computeRegretTenths,
  formatFloat,
  formatTenths,
  type AnalystId,
  type ScreenId,
  type SessionState,
} from '../engine';

export interface AnalystMeta {
  id: AnalystId;
  name: string;
  symbol: string;
  shortRule: string;
  bgHex: string;
  accentHex: string;
  borderClass: string;
  bgClass: string;
  textClass: string;
  chipClass: string;
  keyHint: string;
}

export const ANALYST_META: Record<AnalystId, AnalystMeta> = {
  bull: {
    id: 'bull',
    name: 'Bull',
    symbol: '▲',
    shortRule: 'Always predicts UP',
    bgHex: '#0E3B2B',
    accentHex: '#00C46A',
    borderClass: 'border-[#00C46A]/60',
    bgClass: 'bg-[#0E3B2B]',
    textClass: 'text-[#00C46A]',
    chipClass: 'bg-[#00C46A] text-[#0D1117]',
    keyHint: '1',
  },
  bear: {
    id: 'bear',
    name: 'Bear',
    symbol: '▼',
    shortRule: 'Always predicts DOWN',
    bgHex: '#4A1A1E',
    accentHex: '#F85149',
    borderClass: 'border-[#F85149]/60',
    bgClass: 'bg-[#4A1A1E]',
    textClass: 'text-[#F85149]',
    chipClass: 'bg-[#F85149] text-[#0D1117]',
    keyHint: '2',
  },
  trend: {
    id: 'trend',
    name: 'Trend',
    symbol: '≈',
    shortRule: "Repeats yesterday's move (Day 1: UP)",
    bgHex: '#47380B',
    accentHex: '#D29922',
    borderClass: 'border-[#D29922]/60',
    bgClass: 'bg-[#47380B]',
    textClass: 'text-[#D29922]',
    chipClass: 'bg-[#D29922] text-[#0D1117]',
    keyHint: '3',
  },
};

export const APP_TEXT = {
  title: 'Beat the Market',
  subtitle: 'A recap game for Online Learning and Regret',
  setupHeading: 'The Setup',
  daySteps: [
    {
      num: '1',
      title: 'Place chips',
      detail: 'Commit 10 chips across the three analysts to form your distribution $p_t$.',
    },
    {
      num: '2',
      title: 'Market moves',
      detail: 'The market sees your chips first, then picks UP or DOWN.',
    },
    {
      num: '3',
      title: 'Score loss',
      detail: 'Your daily loss is the share of chips placed on analysts that were wrong.',
    },
  ],
  round1Title: 'Round 1 — All In',
  round1Banner: 'The market sees your choice. It wants your regret to be as large as possible.',
  round2Title: 'Round 2 — Diversify',
  round2Banner:
    'Split your 10 chips freely across the analysts. Your score uses the expected loss, not the single drawn chip.',
  round2DrawDisclaimer: 'Scored by expected loss across all 10 chips — not the single drawn chip.',
  round3Title: 'Round 3 — Let the Algorithm Play',
  round3Subtitle: 'Exponential Weights (Alg. 4.8)',
  realMarketTitle: 'Real Market Replay',
  realMarketHindsightNote: 'Examples were chosen in hindsight for illustration.',
  realMarketDirectionNote:
    'Only the direction counts, not the size of the move. Not a trading strategy and not financial advice.',
  financialAdviceDisclaimer: 'Educational seminar game only — not financial or investment advice.',
  fairRankingNotice: 'For a fair ranking, all teams should use the same market mode.',
};

export const MODERATOR_NOTES: Record<ScreenId, string[]> = {
  setup: [
    'Keep teams to 2–4 for a 20–25 minute seminar slot (default 4 days per round).',
    'All teams should use the same market mode (all Human or all AI) for a fair leaderboard.',
    'Note the random seed if you want to reproduce the exact same Round 2 chip draws later.',
    'Optionally import CSV files for up to 3 real market series before starting.',
  ],
  intro: [
    'Introduce the three analysts: Bull always says UP, Bear always says DOWN, Trend copies yesterday (UP on Day 1).',
    'Emphasize the timing: the market sees your chip distribution before moving (adaptive adversary, Def. 4.2).',
    'Remind teams: smaller regret is better — you are competing against the single best analyst in hindsight.',
  ],
  day: [
    'Round 1 ("All In"): let teams feel how predictable deterministic picks get punished every single day.',
    'Round 2 ("Diversify"): point out that the market sees the split, never the random draw. Score = expected loss.',
    'In Human market mode, ask the rest of the room to act as the adversary and maximize the active team’s regret.',
    'Use keys 1/2/3 to place chips, Backspace to undo last chip, A for all-in, U/D for market move.',
  ],
  'round-summary': [
    'Compare team loss against the best analyst in hindsight ($L_T^*$) to highlight why regret can differ from raw loss.',
    'After Round 1, ask: why did almost everyone end up with regret at least $T/2$?',
    'After Round 3, compare the Exponential Weights regret against the theoretical bound $\\sqrt{(T/2)\\ln N}$.',
  ],
  hedge: [
    'The algorithm starts uniform (33.3% each) and multiplies wrong experts by $e^{-\\eta}$ after each day.',
    'Invite the audience to try to break the algorithm by choosing UP or DOWN.',
    'Point out how weights shift smoothly away from losing experts without ever dropping to zero.',
  ],
  'real-market': [
    'Start slowly for the first 3–5 days, then press Play (P). Use Instant (I) for instruments 2 and 3 if time is short.',
    'Weights move towards experts that lost less. On a sideways series they may stay close together.',
    'Regret compares with the best expert. A small regret does not mean good predictions.',
  ],
  debrief: [
    'Reveal each question first and collect answers from the room before clicking to reveal the explanation.',
    'Connect the live session numbers directly to Thm. 4.7 (deterministic lower bound) and Thm. 4.10 (Hedge upper bound).',
  ],
  end: [
    'Export the session JSON if you want to archive or replay this seminar run later.',
    'Thank the teams and recap the core takeaway: randomization + adaptive exponential weights beat adversarial markets in regret.',
  ],
};

export interface DebriefQuestionData {
  id: string;
  number: number;
  question: string;
  summary: string;
  formulaLatex: string;
  liveQuote: string | null;
  detailPoints: string[];
}

export function buildDebriefQuestions(state: SessionState): DebriefQuestionData[] {
  const T = state.config.daysPerRound;
  const halfT = (T / 2).toFixed(1);

  // Q1 live quote from Round 1
  const r1Teams = state.config.teams
    .map((team) => {
      const tr = state.round1[team.id];
      if (!tr || tr.history.length === 0) return null;
      const best = computeBestAnalystLossTenths(tr.cumAnalystLossesTenths);
      const regret = computeRegretTenths(tr.cumTeamLossTenths, tr.cumAnalystLossesTenths);
      const alwaysWrong = tr.cumTeamLossTenths === tr.history.length * 10;
      return { team, tr, best, regret, alwaysWrong };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  let q1Quote: string | null = null;
  if (r1Teams.length > 0) {
    const worstCaseHit = r1Teams.find((x) => x.alwaysWrong);
    const sample = worstCaseHit ?? r1Teams[0]!;
    const subT = T;
    if (sample.alwaysWrong) {
      q1Quote = `In Round 1, ${sample.team.name} had loss ${formatTenths(sample.tr.cumTeamLossTenths)}, best analyst ${formatTenths(sample.best)}, giving $R_{${subT}} = ${formatTenths(sample.regret)} \\ge ${halfT}$.`;
    } else {
      q1Quote = `In Round 1, ${sample.team.name} finished with loss ${formatTenths(sample.tr.cumTeamLossTenths)}, best analyst ${formatTenths(sample.best)}, $R_{${subT}} = ${formatTenths(sample.regret)}$. Because the human market did not move against them every day, they beat the worst case — against an adversarial market they would suffer loss $${T}.0$ and $R_{${subT}} \\ge ${halfT}$.`;
    }
  }

  // Q2 live quote from Round 2
  const r2Teams = state.config.teams
    .map((team) => {
      const tr = state.round2[team.id];
      if (!tr || tr.history.length === 0) return null;
      const best = computeBestAnalystLossTenths(tr.cumAnalystLossesTenths);
      const regret = computeRegretTenths(tr.cumTeamLossTenths, tr.cumAnalystLossesTenths);
      return { team, tr, best, regret };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  let q2Quote: string | null = null;
  if (r2Teams.length > 0) {
    const bestR2 = [...r2Teams].sort((a, b) => a.regret - b.regret)[0]!;
    q2Quote = `In Round 2, ${bestR2.team.name} achieved $R_{${T}} = ${formatTenths(bestR2.regret)}$ (loss $${formatTenths(bestR2.tr.cumTeamLossTenths)}$, best analyst $${formatTenths(bestR2.best)}$) by adapting their chip split across days.`;
  }

  // Q3 scan session for a real pair where higher loss had lower regret!
  let q3Quote: string | null = null;
  const allEntries: { label: string; loss: number; best: number; regret: number }[] = [];
  for (const x of r1Teams) {
    allEntries.push({
      label: `${x.team.name} (Round 1)`,
      loss: x.tr.cumTeamLossTenths,
      best: x.best,
      regret: x.regret,
    });
  }
  for (const x of r2Teams) {
    allEntries.push({
      label: `${x.team.name} (Round 2)`,
      loss: x.tr.cumTeamLossTenths,
      best: x.best,
      regret: x.regret,
    });
  }
  outer: for (let i = 0; i < allEntries.length; i += 1) {
    for (let j = 0; j < allEntries.length; j += 1) {
      const a = allEntries[i]!;
      const b = allEntries[j]!;
      if (a.loss > b.loss && a.regret < b.regret) {
        q3Quote = `From this session: ${a.label} had a larger loss ($${formatTenths(a.loss)}$, best analyst $${formatTenths(a.best)}$) yet smaller regret $R_{${T}} = ${formatTenths(a.regret)}$ than ${b.label} (loss $${formatTenths(b.loss)}$, best analyst $${formatTenths(b.best)}$, $R_{${T}} = ${formatTenths(b.regret)}$).`;
        break outer;
      }
    }
  }

  // Q4 live quote from Round 3
  let q4Quote: string | null = null;
  if (state.config.enableRound3 && state.round3.history.length > 0) {
    const last = state.round3.history[state.round3.history.length - 1]!;
    q4Quote = `In Round 3, Exponential Weights achieved loss $${formatFloat(last.cumLoss, 2)}$, best analyst $${formatFloat(last.bestAnalystLoss, 1)}$, and regret $R_{${T}} = ${formatFloat(last.regret, 2)} \\le ${formatFloat(state.round3.bound, 2)}$ (theoretical bound).`;
  }

  return [
    {
      id: 'q1',
      number: 1,
      question: 'Why could the market always beat you in Round 1?',
      summary:
        'You were completely predictable: putting all 10 chips on one analyst lets an adaptive market pick the opposite move every day.',
      formulaLatex: `\\hat{L}_T = T,\\quad L_T(\\text{Bull}) + L_T(\\text{Bear}) = T \\implies L_T^* \\le \\frac{T}{2} \\implies R_T \\ge \\frac{T}{2}`,
      liveQuote: q1Quote,
      detailPoints: [
        'Bull and Bear always disagree, so their combined losses equal exactly $T$.',
        `Therefore the better of Bull and Bear loses at most $T/2$ ($${halfT}$ for $T = ${T}$).`,
        'Any deterministic learner suffers linear regret $R_T \\ge T/2$ against an adaptive adversary (Thm. 4.7).',
      ],
    },
    {
      id: 'q2',
      number: 2,
      question: 'Is splitting the chips alone enough?',
      summary:
        'No — a static split still suffers linear regret. Your distribution must adapt to past losses.',
      formulaLatex: `p_t = (0.5, 0.5, 0),\\; T\\text{ UP days} \\implies \\hat{L}_T = \\frac{T}{2},\\; L_T^* = 0 \\implies R_T = \\frac{T}{2}`,
      liveQuote: q2Quote,
      detailPoints: [
        `A fixed 50/50 split on Bull and Bear against $${T}$ UP days incurs loss $${halfT}$, while Bull loses $0$.`,
        `That still gives $R_{${T}} = ${halfT}$ — no better than Round 1's worst case.`,
        'Randomization prevents single-day ambush, but adaptation is required for sublinear regret.',
      ],
    },
    {
      id: 'q3',
      number: 3,
      question: 'Can a larger loss come with a smaller regret?',
      summary:
        'Yes! Regret measures how close you came to the best analyst in hindsight, not your raw loss.',
      formulaLatex: `\\hat{L}_4 = 3,\\; L_4^* = 2 \\Rightarrow R_4 = 1 \\quad<\\quad \\hat{L}_4 = 2,\\; L_4^* = 0 \\Rightarrow R_4 = 2`,
      liveQuote: q3Quote,
      detailPoints: [
        'On a volatile market where every analyst makes mistakes ($L_4^* = 2$), losing $3$ gives $R_4 = 1$.',
        'On a clean one-sided market ($L_4^* = 0$), losing $2$ gives a worse regret $R_4 = 2$.',
        'Small regret means you tracked the best available expert — even when the market itself is hard to predict.',
      ],
    },
    {
      id: 'q4',
      number: 4,
      question: 'How should your chips move after each day?',
      summary:
        'Shift probability mass away from analysts that lost using Exponential Weights (Alg. 4.8).',
      formulaLatex: `w_{t+1}(i) = w_t(i)\\,e^{-\\eta\\,\\ell_t(i)},\\quad \\eta = \\sqrt{\\frac{8\\ln N}{T}},\\quad R_T \\le \\sqrt{\\frac{T}{2}\\ln N}`,
      liveQuote: q4Quote,
      detailPoints: [
        `For $N = 3$ experts and $T = ${T}$ days, the theoretical bound is $\\sqrt{(${T}/2)\\ln 3} \\approx ${formatFloat(Math.sqrt((T / 2) * Math.log(3)), 2)}$.`,
        'Regret grows as $O(\\sqrt{T})$ instead of $O(T)$, so average regret $R_T / T$ vanishes as $T$ grows (Thm. 4.10).',
        'No analyst weight ever hits zero, keeping the learner able to recover if the market regime flips.',
      ],
    },
  ];
}

export const KEYBOARD_SHORTCUTS = [
  { scope: 'Global', keys: 'Space / →', desc: 'Advance to next step' },
  { scope: 'Global', keys: '←', desc: 'Go back (Intro / Debrief / End)' },
  { scope: 'Global', keys: 'S', desc: 'Toggle scoreboard overlay' },
  { scope: 'Global', keys: 'F', desc: 'Toggle fullscreen' },
  { scope: 'Global', keys: '?', desc: 'Toggle shortcut help' },
  { scope: 'Global', keys: 'Esc', desc: 'Close overlays' },
  { scope: 'Trading Day', keys: '1 / 2 / 3', desc: 'Add chip to Bull / Bear / Trend' },
  { scope: 'Trading Day', keys: 'Backspace', desc: 'Remove last placed chip' },
  { scope: 'Trading Day', keys: 'A', desc: 'Put all 10 chips on selected analyst' },
  { scope: 'Trading Day', keys: 'Enter', desc: 'Lock in 10 chips' },
  { scope: 'Trading Day', keys: 'U / D', desc: 'Market moves UP / DOWN (Human mode)' },
  { scope: 'Real Market', keys: '→ / ←', desc: 'Step forward / backward one day' },
  { scope: 'Real Market', keys: 'P', desc: 'Play / pause automatic playback' },
  { scope: 'Real Market', keys: 'I', desc: 'Instant jump to final day T' },
  { scope: 'Real Market', keys: 'R', desc: 'Reset selected instrument to day 0' },
  { scope: 'Real Market', keys: '1 / 2 / 3', desc: 'Switch between instruments' },
];
