import { motion, useReducedMotion } from 'framer-motion';
import { useEffect } from 'react';
import { AnalystCard } from '../components/AnalystCard';
import { MarketPanel } from '../components/MarketPanel';
import { MathFormula } from '../components/MathFormula';
import { RegretChart } from '../components/RegretChart';
import { ANALYST_META, APP_TEXT } from '../content/strings';
import {
  ANALYST_IDS,
  chooseAiMarketMoveForHedge,
  formatFloat,
  getAllPredictions,
  type SessionState,
} from '../engine';
import { useGameStore } from '../store/useGameStore';

interface HedgeScreenProps {
  session: SessionState;
  projector?: boolean;
}

export function HedgeScreen({ session, projector = false }: HedgeScreenProps) {
  const dispatch = useGameStore((s) => s.dispatch);
  const aiThinking = useGameStore((s) => s.syncedUi.aiThinking);
  const setAiThinking = useGameStore((s) => s.setAiThinking);
  const demoMode = useGameStore((s) => s.demoMode);
  const reduceMotion = useReducedMotion();

  const hedge = session.round3;
  const phase = session.round3Phase;
  const latestRecord =
    phase !== 'market-move' && hedge.history.length > 0
      ? hedge.history[hedge.history.length - 1]
      : undefined;

  // Trigger AI market move if Round 3 uses AI mode
  useEffect(() => {
    if (projector) return;
    if (phase !== 'market-move' || session.config.round3MarketMode !== 'ai') {
      if (aiThinking) setAiThinking(false);
      return;
    }

    setAiThinking(true);
    const delay = demoMode ? 350 : 900;
    const timer = window.setTimeout(() => {
      const decision = chooseAiMarketMoveForHedge(session.config.round3AiStrategy, hedge);
      setAiThinking(false);
      dispatch({ type: 'HEDGE_MARKET_MOVE', move: decision.move, reason: decision.reason });
    }, delay);

    return () => window.clearTimeout(timer);
  }, [
    projector,
    phase,
    session.config.round3MarketMode,
    session.config.round3AiStrategy,
    hedge,
    demoMode,
    dispatch,
    setAiThinking,
    aiThinking,
  ]);

  const predictions = latestRecord
    ? latestRecord.predictions
    : getAllPredictions(hedge.lastMarketMove);
  const shownProbs = hedge.probs;
  const shownWeights = hedge.weights;
  const dayDisplay =
    phase === 'market-move'
      ? Math.min(hedge.history.length + 1, hedge.totalDays)
      : hedge.history.length;

  const regretSeries = hedge.history.map((h) => h.regret);
  const bestLoss = Math.min(
    hedge.cumAnalystLosses.bull,
    hedge.cumAnalystLosses.bear,
    hedge.cumAnalystLosses.trend,
  );
  const currentRegret = hedge.cumLoss - bestLoss;

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-4" data-testid="hedge-screen">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#30363D] bg-[#161B22] px-5 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-md bg-[#47380B] px-2.5 py-1 font-mono text-xs font-bold uppercase text-[#D29922]">
            {APP_TEXT.round3Title}
          </span>
          <span
            className={`font-mono font-bold text-[#E6EDF3] ${projector ? 'text-2xl' : 'text-lg'}`}
          >
            Day {dayDisplay} / {hedge.totalDays}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 font-mono text-sm text-[#9DA7B3]">
          <span>
            <MathFormula latex="\eta =" />{' '}
            <strong className="text-[#E6EDF3]">{formatFloat(hedge.eta, 3)}</strong>
          </span>
          <span>
            Bound <MathFormula latex="\le" />{' '}
            <strong className="text-[#D29922]">{formatFloat(hedge.bound, 2)}</strong>
          </span>
          <div className="hidden items-center gap-1.5 sm:flex">
            {Array.from({ length: hedge.totalDays }).map((_, i) => {
              const done = i < hedge.history.length;
              const active = i === hedge.history.length && phase === 'market-move';
              return (
                <span
                  key={i}
                  className={`h-2.5 w-2.5 rounded-full ${
                    done ? 'bg-[#00C46A]' : active ? 'bg-[#D29922]' : 'bg-[#30363D]'
                  }`}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Main 3-column layout */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Analysts */}
        <div className="space-y-3 lg:col-span-4">
          {ANALYST_IDS.map((id) => {
            const outcome = latestRecord
              ? latestRecord.analystLosses[id] === 0
                ? 'right'
                : 'wrong'
              : null;
            return (
              <AnalystCard
                key={id}
                analystId={id}
                prediction={predictions[id]}
                runningLossFloat={hedge.cumAnalystLosses[id]}
                outcome={outcome}
                projector={projector}
              />
            );
          })}
        </div>

        {/* Center: Animated probability bars */}
        <div className="flex flex-col justify-between rounded-xl border border-[#30363D] bg-[#161B22] p-5 lg:col-span-4">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <h2 className={`font-bold text-[#E6EDF3] ${projector ? 'text-2xl' : 'text-lg'}`}>
                Algorithm Weights <MathFormula latex="p_t" />
              </h2>
              <span className="font-mono text-xs text-[#D29922]">Alg. 4.8</span>
            </div>
            <p className={`mb-5 text-[#9DA7B3] ${projector ? 'text-lg' : 'text-xs'}`}>
              {phase === 'market-move'
                ? 'Current probability distribution before market moves.'
                : 'Updated distribution after exponential weight penalty.'}
            </p>

            <div className="space-y-5">
              {ANALYST_IDS.map((id) => {
                const meta = ANALYST_META[id];
                const pct = shownProbs[id] * 100;
                const prevPct = latestRecord ? latestRecord.probs[id] * 100 : pct;
                const delta = pct - prevPct;

                return (
                  <div key={id} data-testid={`hedge-bar-${id}`}>
                    <div className="mb-1.5 flex items-baseline justify-between">
                      <div className="flex items-center gap-2">
                        <span className={`font-mono text-xl font-bold ${meta.textClass}`}>
                          {meta.symbol}
                        </span>
                        <span
                          className={`font-semibold text-[#E6EDF3] ${projector ? 'text-2xl' : 'text-base'}`}
                        >
                          {meta.name}
                        </span>
                      </div>
                      <div className="flex items-baseline gap-2 font-mono">
                        <span
                          className={`font-bold tabular-nums text-[#E6EDF3] ${
                            projector ? 'text-3xl' : 'text-2xl'
                          }`}
                        >
                          {pct.toFixed(1)}%
                        </span>
                        {latestRecord && Math.abs(delta) >= 0.05 && (
                          <span
                            className={`text-xs ${delta > 0 ? 'text-[#00C46A]' : 'text-[#F85149]'}`}
                          >
                            ({delta > 0 ? '+' : ''}
                            {delta.toFixed(1)}%)
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="h-7 w-full overflow-hidden rounded-lg border border-[#30363D] bg-[#0D1117]">
                      <motion.div
                        animate={{ width: `${Math.max(pct, 1)}%` }}
                        transition={
                          reduceMotion
                            ? { duration: 0 }
                            : { type: 'spring', stiffness: 140, damping: 20 }
                        }
                        style={{ backgroundColor: meta.accentHex }}
                        className="h-full rounded-r"
                      />
                    </div>
                    <div className="mt-1 flex justify-between font-mono text-[11px] text-[#9DA7B3]">
                      <span>
                        <MathFormula latex="w =" /> {shownWeights[id].toFixed(3)}
                      </span>
                      {latestRecord && latestRecord.analystLosses[id] === 1 && (
                        <span className="text-[#F85149]">
                          <MathFormula latex="\times e^{-\eta}" /> penalty
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 rounded-lg border border-[#30363D] bg-[#0D1117] px-3 py-2 text-center text-xs text-[#9DA7B3]">
            <MathFormula latex="w_{t+1}(i) = w_t(i)\cdot e^{-\eta \ell_t(i)},\quad p_t(i) = \frac{w_t(i)}{W_t}" />
          </div>
        </div>

        {/* Right: Market Panel */}
        <div className="lg:col-span-4">
          <MarketPanel
            marketMode={session.config.round3MarketMode}
            aiStrategy={session.config.round3AiStrategy}
            readyForMove={phase === 'market-move'}
            aiThinking={aiThinking}
            revealedMove={latestRecord?.marketMove ?? null}
            revealedReason={latestRecord?.marketReason}
            readOnly={projector}
            projector={projector}
            onMove={(move) => dispatch({ type: 'HEDGE_MARKET_MOVE', move })}
          />
        </div>
      </div>

      {/* Bottom metrics & next step strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#30363D] bg-[#161B22] p-4">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <div className="text-xs uppercase tracking-wider text-[#9DA7B3]">
              Algorithm Loss <MathFormula latex="\hat{L}" />
            </div>
            <div
              className={`font-mono font-bold tabular-nums text-[#E6EDF3] ${projector ? 'text-4xl' : 'text-2xl'}`}
            >
              {formatFloat(hedge.cumLoss, 2)}
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-[#9DA7B3]">
              Best Analyst <MathFormula latex="L^*" />
            </div>
            <div
              className={`font-mono font-bold tabular-nums text-[#9DA7B3] ${projector ? 'text-4xl' : 'text-2xl'}`}
            >
              {formatFloat(bestLoss, 1)}
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-[#9DA7B3]">
              Regret <MathFormula latex="R_t" />
            </div>
            <div
              data-testid="hedge-regret"
              className={`font-mono font-bold tabular-nums ${projector ? 'text-5xl' : 'text-3xl'} ${
                currentRegret <= hedge.bound + 1e-9 ? 'text-[#00C46A]' : 'text-[#F85149]'
              }`}
            >
              {formatFloat(currentRegret, 2)}
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-[#9DA7B3]">Bound</div>
            <div
              className={`font-mono font-bold tabular-nums text-[#D29922] ${projector ? 'text-4xl' : 'text-2xl'}`}
            >
              ≤ {formatFloat(hedge.bound, 2)}
            </div>
          </div>
          <div className="hidden sm:block">
            <RegretChart
              series={regretSeries}
              maxDays={hedge.totalDays}
              bound={hedge.bound}
              stroke="#00C46A"
              width={140}
              height={42}
            />
          </div>
        </div>

        {!projector && phase !== 'market-move' && (
          <button
            type="button"
            onClick={() => dispatch({ type: 'NEXT_STEP' })}
            data-testid="hedge-next-button"
            className="rounded-xl bg-[#00C46A] px-6 py-3 text-base font-bold text-[#0D1117] transition hover:brightness-110"
          >
            {phase === 'done'
              ? 'Compare With Teams →'
              : `Next Day (Day ${hedge.history.length + 1}) →`}
          </button>
        )}
      </div>
    </div>
  );
}
