import { MathFormula } from '../components/MathFormula';
import { Scoreboard } from '../components/Scoreboard';
import { formatFloat, getScoreboardRows, type SessionState } from '../engine';
import { useGameStore } from '../store/useGameStore';

interface RoundSummaryScreenProps {
  session: SessionState;
  projector?: boolean;
}

export function RoundSummaryScreen({ session, projector = false }: RoundSummaryScreenProps) {
  const dispatch = useGameStore((s) => s.dispatch);
  const round = session.currentRound;
  const rows = getScoreboardRows(session, round);

  const heading =
    round === 1
      ? 'Round 1 Standings — All In'
      : round === 2
        ? 'Round 2 Standings — Diversify'
        : 'Round 3 Comparison — Teams vs. Algorithm';

  let nextButtonLabel = 'Continue →';
  if (round === 1) {
    nextButtonLabel = 'Start Round 2: Diversify →';
  } else if (round === 2) {
    if (session.config.enableRound3) {
      nextButtonLabel = 'Start Round 3: Algorithm →';
    } else if (session.config.enableRealMarket && session.instruments.length > 0) {
      nextButtonLabel = 'Open Real Market Replay →';
    } else {
      nextButtonLabel = 'Proceed to Debrief →';
    }
  } else {
    if (session.config.enableRealMarket && session.instruments.length > 0) {
      nextButtonLabel = 'Open Real Market Replay →';
    } else {
      nextButtonLabel = 'Proceed to Debrief →';
    }
  }

  const hedgeLast =
    round === 3 && session.round3.history.length > 0
      ? session.round3.history[session.round3.history.length - 1]
      : null;

  return (
    <div className="mx-auto max-w-6xl space-y-6 py-4" data-testid="round-summary-screen">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-sm uppercase tracking-widest text-[#00C46A]">
            Round {round} Complete · T = {session.config.daysPerRound} days
          </div>
          <h1 className={`font-bold text-[#E6EDF3] ${projector ? 'text-5xl' : 'text-3xl'}`}>
            {heading}
          </h1>
        </div>

        {!projector && (
          <button
            type="button"
            onClick={() => dispatch({ type: 'NEXT_STEP' })}
            data-testid="round-summary-next-button"
            className="rounded-xl bg-[#00C46A] px-6 py-3 text-lg font-bold text-[#0D1117] transition hover:brightness-110"
          >
            {nextButtonLabel}
          </button>
        )}
      </div>

      {/* Round 3 theoretical bound comparison banner */}
      {round === 3 && hedgeLast && (
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#D29922]/50 bg-[#47380B]/30 p-5 md:grid-cols-3">
          <div>
            <div className="text-xs uppercase tracking-wider text-[#9DA7B3]">
              Algorithm Regret <MathFormula latex={`R_{${session.round3.totalDays}}`} />
            </div>
            <div className="mt-1 font-mono text-4xl font-bold text-[#00C46A]">
              {formatFloat(hedgeLast.regret, 2)}
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-[#9DA7B3]">
              Theoretical Bound (Thm. 4.10)
            </div>
            <div className="mt-1 flex items-baseline gap-3">
              <span className="font-mono text-4xl font-bold text-[#D29922]">
                ≤ {formatFloat(session.round3.bound, 2)}
              </span>
            </div>
          </div>
          <div className="flex items-center text-sm text-[#E6EDF3]">
            <MathFormula
              latex={`R_T \\le \\sqrt{\\frac{T}{2}\\ln N} = \\sqrt{\\frac{${session.round3.totalDays}}{2}\\ln 3} \\approx ${formatFloat(session.round3.bound, 2)}`}
            />
          </div>
        </div>
      )}

      <Scoreboard rows={rows} totalDays={session.config.daysPerRound} projector={projector} />

      {round === 1 && (
        <p className={`text-center text-[#9DA7B3] ${projector ? 'text-xl' : 'text-sm'}`}>
          Notice how smaller regret means staying closer to the single best analyst in hindsight (
          <MathFormula latex="L_T^*" />
          ).
        </p>
      )}
    </div>
  );
}
