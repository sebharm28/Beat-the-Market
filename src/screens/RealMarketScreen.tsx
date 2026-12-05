import { motion, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircleIcon, PauseIcon, PlayIcon, XCircleIcon } from '../components/Icons';
import { MathFormula } from '../components/MathFormula';
import { ANALYST_META, APP_TEXT } from '../content/strings';
import {
  ANALYST_IDS,
  evaluateRealMarketSeries,
  formatFloat,
  type RealMarketSeriesResult,
  type SessionState,
} from '../engine';
import { useGameStore } from '../store/useGameStore';

interface RealMarketScreenProps {
  session: SessionState;
  projector?: boolean;
}

const SPEEDS = [2, 10, 40] as const;

export function RealMarketScreen({ session, projector = false }: RealMarketScreenProps) {
  const dispatch = useGameStore((s) => s.dispatch);
  const viewMode = useGameStore((s) => s.syncedUi.realMarketView);
  const setViewMode = useGameStore((s) => s.setRealMarketView);
  const stage = useGameStore((s) => s.syncedUi.realMarketStage);
  const setStage = useGameStore((s) => s.setRealMarketStage);
  const reduceMotion = useReducedMotion();

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(10);
  const stageTimersRef = useRef<number[]>([]);

  const evaluatedAll: RealMarketSeriesResult[] = useMemo(
    () => session.instruments.map(evaluateRealMarketSeries),
    [session.instruments],
  );

  const selectedIdx = Math.min(session.realMarketIndex, Math.max(0, evaluatedAll.length - 1));
  const series = evaluatedAll[selectedIdx];
  const rawDay = session.realMarketDays[selectedIdx] ?? 0;
  const currentDay = series ? Math.min(rawDay, series.totalDays) : 0;

  const clearStageTimers = useCallback(() => {
    for (const id of stageTimersRef.current) {
      window.clearTimeout(id);
    }
    stageTimersRef.current = [];
  }, []);

  const triggerSlowStep = useCallback(() => {
    if (!series) return;
    if (currentDay >= series.totalDays) return;
    setPlaying(false);
    clearStageTimers();

    const nextDay = currentDay + 1;
    dispatch({ type: 'SET_REAL_MARKET_DAY', day: nextDay });

    if (reduceMotion) {
      setStage('weights');
      return;
    }

    setStage('predictions');
    stageTimersRef.current.push(
      window.setTimeout(() => setStage('move'), 180),
      window.setTimeout(() => setStage('losses'), 380),
      window.setTimeout(() => setStage('weights'), 580),
    );
  }, [series, currentDay, clearStageTimers, dispatch, reduceMotion, setStage]);

  const stepBack = useCallback(() => {
    if (!series) return;
    setPlaying(false);
    clearStageTimers();
    setStage('idle');
    dispatch({ type: 'SET_REAL_MARKET_DAY', day: Math.max(0, currentDay - 1) });
  }, [series, currentDay, clearStageTimers, dispatch, setStage]);

  const jumpInstant = useCallback(() => {
    if (!series) return;
    setPlaying(false);
    clearStageTimers();
    setStage('weights');
    dispatch({ type: 'SET_REAL_MARKET_DAY', day: series.totalDays });
  }, [series, clearStageTimers, dispatch, setStage]);

  const resetInstrument = useCallback(() => {
    setPlaying(false);
    clearStageTimers();
    setStage('idle');
    dispatch({ type: 'SET_REAL_MARKET_DAY', day: 0 });
  }, [clearStageTimers, dispatch, setStage]);

  // Automatic Play loop
  useEffect(() => {
    if (projector || !playing || !series) return;
    if (currentDay >= series.totalDays) {
      setPlaying(false);
      return;
    }

    const intervalMs = Math.max(25, Math.round(1000 / speed));
    const timer = window.setTimeout(() => {
      setStage('weights');
      dispatch({ type: 'SET_REAL_MARKET_DAY', day: Math.min(series.totalDays, currentDay + 1) });
    }, intervalMs);

    return () => window.clearTimeout(timer);
  }, [projector, playing, series, currentDay, speed, dispatch, setStage]);

  // Real Market keyboard shortcuts (take precedence over global shortcuts!)
  useEffect(() => {
    if (projector) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        triggerSlowStep();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        stepBack();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        e.stopPropagation();
        setPlaying((p) => {
          if (!p && series && currentDay >= series.totalDays) {
            dispatch({ type: 'SET_REAL_MARKET_DAY', day: 0 });
          }
          return !p;
        });
      } else if (e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        e.stopPropagation();
        jumpInstant();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        e.stopPropagation();
        resetInstrument();
      } else if (e.key === '1' || e.key === '2' || e.key === '3') {
        const idx = Number(e.key) - 1;
        if (idx < session.instruments.length) {
          e.preventDefault();
          e.stopPropagation();
          setPlaying(false);
          clearStageTimers();
          setStage('idle');
          dispatch({ type: 'SET_REAL_MARKET_INSTRUMENT', index: idx });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [
    projector,
    triggerSlowStep,
    stepBack,
    jumpInstant,
    resetInstrument,
    series,
    currentDay,
    session.instruments.length,
    clearStageTimers,
    dispatch,
    setStage,
  ]);

  useEffect(() => clearStageTimers, [clearStageTimers]);

  // Price points visible up to currentDay (points index 0 is initial baseline before day 1)
  const visiblePricePoints = useMemo(() => {
    const pts: { x: number; close: number; date: string }[] = [];
    if (!series || series.steps.length === 0) return pts;
    pts.push({
      x: 0,
      close: series.steps[0]!.prevClose,
      date: series.steps[0]!.prevDate,
    });
    for (let i = 0; i < currentDay; i += 1) {
      const s = series.steps[i]!;
      pts.push({ x: i + 1, close: s.close, date: s.date });
    }
    return pts;
  }, [series, currentDay]);

  const allCloses = useMemo(() => {
    if (!series || series.steps.length === 0) return [100];
    return [series.steps[0]!.prevClose, ...series.steps.map((s) => s.close)];
  }, [series]);

  // SVG coordinate helpers (shared horizontal axis: 0..totalDays)
  const chartW = 760;
  const priceH = 225;
  const weightH = 140;
  const padL = 56;
  const padR = 20;
  const padT = 16;
  const padB = 26;
  const innerW = chartW - padL - padR;

  const totalDaysForChart = series?.totalDays ?? 0;
  const xForDay = (d: number) =>
    totalDaysForChart <= 0 ? padL : padL + (d / totalDaysForChart) * innerW;
  const yForProb = (prob: number) =>
    padT + (weightH - padT - padB) - prob * (weightH - padT - padB);

  const weightPolylines = useMemo(() => {
    if (!series) {
      return { bull: '', bear: '', trend: '' };
    }
    const build = (id: 'bull' | 'bear' | 'trend') => {
      const xAt = (d: number) =>
        series.totalDays <= 0 ? padL : padL + (d / series.totalDays) * innerW;
      const yAt = (prob: number) => padT + (weightH - padT - padB) - prob * (weightH - padT - padB);
      const pts: string[] = [`${xAt(0).toFixed(1)},${yAt(series.initialProbs[id]).toFixed(1)}`];
      for (let i = 0; i < currentDay; i += 1) {
        const s = series.steps[i]!;
        pts.push(`${xAt(i + 1).toFixed(1)},${yAt(s.probsAfter[id]).toFixed(1)}`);
      }
      return pts.join(' ');
    };
    return {
      bull: build('bull'),
      bear: build('bear'),
      trend: build('trend'),
    };
  }, [series, currentDay, innerW]);

  if (!series) {
    return <div className="p-8 text-center text-[#9DA7B3]">No price series loaded.</div>;
  }

  const currentStep = currentDay > 0 ? series.steps[currentDay - 1] : undefined;
  const shownProbs = currentStep
    ? stage === 'predictions' || stage === 'move' || stage === 'losses'
      ? currentStep.probsBefore
      : currentStep.probsAfter
    : series.initialProbs;

  const showMoveAndLoss = currentStep !== undefined && stage !== 'predictions';

  const minPrice = Math.min(...allCloses);
  const maxPrice = Math.max(...allCloses);
  const priceSpan = Math.max(maxPrice - minPrice, 1e-6);

  const yForPrice = (price: number) =>
    padT + (priceH - padT - padB) - ((price - minPrice) / priceSpan) * (priceH - padT - padB);

  const pricePolyline = visiblePricePoints
    .map((p) => `${xForDay(p.x).toFixed(1)},${yForPrice(p.close).toFixed(1)}`)
    .join(' ');

  const cursorX = xForDay(currentDay);
  const cursorPrice = visiblePricePoints[visiblePricePoints.length - 1]?.close ?? minPrice;

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-3" data-testid="real-market-screen">
      {/* Prominent Share Name Hero Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#30363D] bg-[#161B22] px-5 py-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-md bg-[#0E3B2B] px-2.5 py-0.5 font-mono text-xs font-bold uppercase text-[#00C46A]">
              {APP_TEXT.realMarketTitle}
            </span>
            {series.instrument.identifier && (
              <span className="rounded border border-[#30363D] bg-[#0D1117] px-2 py-0.5 font-mono text-xs text-[#E6EDF3]">
                {series.instrument.identifier}
              </span>
            )}
            <span className="rounded bg-[#0D1117] px-2 py-0.5 font-mono text-xs text-[#9DA7B3]">
              {series.instrument.currency}
            </span>
            {series.instrument.isSynthetic && (
              <span className="rounded bg-[#47380B] px-2 py-0.5 font-mono text-xs font-semibold uppercase text-[#D29922]">
                synthetic data
              </span>
            )}
          </div>
          <h1
            data-testid="real-market-share-name"
            className={`truncate font-bold tracking-tight text-[#E6EDF3] ${
              projector ? 'text-4xl lg:text-5xl' : 'text-2xl lg:text-3xl'
            }`}
          >
            {series.instrument.name}
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#9DA7B3]">
            <span className="font-mono">
              {series.startDate} → {series.endDate}
            </span>
            <span>Source: {series.instrument.source}</span>
            <span>{APP_TEXT.realMarketHindsightNote}</span>
            <span className="hidden xl:inline text-[#D29922]">
              {APP_TEXT.realMarketDirectionNote}
            </span>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          {/* Instrument switcher (when multiple shares loaded) */}
          {evaluatedAll.length > 1 && (
            <div className="flex flex-wrap justify-end gap-1.5">
              {evaluatedAll.map((item, idx) => (
                <button
                  key={item.instrument.id}
                  type="button"
                  disabled={projector}
                  onClick={() => {
                    setPlaying(false);
                    clearStageTimers();
                    setStage('idle');
                    dispatch({ type: 'SET_REAL_MARKET_INSTRUMENT', index: idx });
                  }}
                  data-testid={`instrument-tab-${idx}`}
                  className={`rounded-lg border px-3 py-1 text-xs font-semibold transition ${
                    idx === selectedIdx
                      ? 'border-[#00C46A] bg-[#0E3B2B] text-[#E6EDF3]'
                      : 'border-[#30363D] bg-[#0D1117] text-[#9DA7B3] hover:text-[#E6EDF3]'
                  }`}
                >
                  <span className="mr-1.5 font-mono opacity-70">{idx + 1}</span>
                  {item.instrument.name}
                </button>
              ))}
            </div>
          )}

          {!projector && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  dispatch({ type: 'GO_TO_SETUP' });
                }}
                data-testid="real-market-setup-button"
                className="rounded-lg border border-[#30363D] bg-[#0D1117] px-3 py-1.5 text-xs font-medium text-[#9DA7B3] hover:border-[#9DA7B3] hover:text-[#E6EDF3]"
              >
                ← Setup
              </button>
              <button
                type="button"
                onClick={() => setViewMode(viewMode === 'chart' ? 'summary' : 'chart')}
                data-testid="real-market-summary-toggle"
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  viewMode === 'summary'
                    ? 'border-[#D29922] bg-[#47380B] text-[#D29922]'
                    : 'border-[#30363D] bg-[#0D1117] text-[#E6EDF3] hover:border-[#9DA7B3]'
                }`}
              >
                {viewMode === 'summary' ? 'Back to Charts' : 'All Instruments Summary'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  dispatch({ type: 'NEXT_STEP' });
                }}
                data-testid="real-market-next-button"
                className="rounded-lg bg-[#00C46A] px-4 py-1.5 text-sm font-bold text-[#0D1117] hover:brightness-110"
              >
                Proceed to Debrief →
              </button>
            </div>
          )}
        </div>
      </div>

      {/* End View Summary Table across all instruments */}
      {viewMode === 'summary' ? (
        <div
          className="overflow-hidden rounded-xl border border-[#30363D] bg-[#161B22]"
          data-testid="real-market-summary-table"
        >
          <div className="border-b border-[#30363D] px-5 py-3">
            <h2 className="text-xl font-bold text-[#E6EDF3]">
              Real Market Summary — All Instruments (Exponential Weights, Alg. 4.8)
            </h2>
            <p className="text-xs text-[#9DA7B3]">{APP_TEXT.realMarketDirectionNote}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#30363D] bg-[#0D1117]/70 text-xs uppercase tracking-wider text-[#9DA7B3]">
                  <th className="px-4 py-3">Instrument</th>
                  <th className="px-4 py-3 text-right">Days T</th>
                  <th className="px-4 py-3 text-right text-[#00C46A]">▲ Up</th>
                  <th className="px-4 py-3 text-right text-[#F85149]">▼ Down</th>
                  <th className="px-4 py-3">
                    Final Weights <MathFormula latex="p_T" />
                  </th>
                  <th className="px-4 py-3">Best Expert</th>
                  <th className="px-4 py-3 text-right">
                    Alg. Loss <MathFormula latex="\hat{L}_T" />
                  </th>
                  <th className="px-4 py-3 text-right">
                    Regret <MathFormula latex="R_T" />
                  </th>
                  <th className="px-4 py-3 text-right">Bound</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#30363D] font-mono text-sm">
                {evaluatedAll.map((item) => (
                  <tr key={item.instrument.id} className="hover:bg-[#1C222B]">
                    <td className="px-4 py-3.5 font-sans font-bold text-[#E6EDF3]">
                      {item.instrument.name}
                      {item.instrument.isSynthetic && (
                        <span className="ml-2 rounded bg-[#47380B] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#D29922]">
                          synthetic data
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right">{item.totalDays}</td>
                    <td className="px-4 py-3.5 text-right text-[#00C46A]">{item.upDays}</td>
                    <td className="px-4 py-3.5 text-right text-[#F85149]">{item.downDays}</td>
                    <td className="px-4 py-3.5 text-xs">
                      <span className="text-[#00C46A]">
                        ▲ {(item.finalProbs.bull * 100).toFixed(1)}%
                      </span>{' '}
                      ·{' '}
                      <span className="text-[#F85149]">
                        ▼ {(item.finalProbs.bear * 100).toFixed(1)}%
                      </span>{' '}
                      ·{' '}
                      <span className="text-[#D29922]">
                        ≈ {(item.finalProbs.trend * 100).toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-sans font-semibold text-[#E6EDF3]">
                      {ANALYST_META[item.bestAnalyst].symbol} {ANALYST_META[item.bestAnalyst].name}{' '}
                      <span className="font-mono text-xs text-[#9DA7B3]">
                        ({item.bestAnalystLoss})
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">{formatFloat(item.finalLoss, 2)}</td>
                    <td className="px-4 py-3.5 text-right font-bold text-[#00C46A]">
                      {formatFloat(item.finalRegret, 2)}
                    </td>
                    <td className="px-4 py-3.5 text-right text-[#D29922]">
                      ≤ {formatFloat(item.bound, 2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Main 16:9 Chart + Bars view */
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left (~2/3): Price chart + Weights over time */}
          <div className="space-y-3 lg:col-span-8">
            {/* Price Chart */}
            <div className="rounded-xl border border-[#30363D] bg-[#161B22] p-4">
              <div className="mb-2 flex items-center justify-between text-xs text-[#9DA7B3]">
                <span className="font-semibold uppercase tracking-wider text-[#E6EDF3]">
                  Closing Price ({series.instrument.currency}) — future prices hidden
                </span>
                <span className="font-mono">
                  {currentStep
                    ? `${currentStep.date}: ${currentStep.close.toFixed(2)} (${currentStep.marketMove === 'up' ? '▲ UP' : '▼ DOWN'})`
                    : `${series.startDate}: ${cursorPrice.toFixed(2)} (Start)`}
                </span>
              </div>

              <svg
                viewBox={`0 0 ${chartW} ${priceH}`}
                className="h-auto w-full"
                aria-label="Instrument closing price chart"
              >
                {/* Horizontal grid lines */}
                {[0, 0.5, 1].map((frac) => {
                  const val = minPrice + frac * priceSpan;
                  const y = yForPrice(val);
                  return (
                    <g key={frac}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={chartW - padR}
                        y2={y}
                        stroke="#30363D"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        fill="#9DA7B3"
                        fontSize={11}
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {val.toFixed(0)}
                      </text>
                    </g>
                  );
                })}

                {/* Hidden future region */}
                {currentDay < series.totalDays && (
                  <rect
                    x={cursorX}
                    y={padT}
                    width={Math.max(0, chartW - padR - cursorX)}
                    height={priceH - padT - padB}
                    fill="#0D1117"
                    fillOpacity={0.55}
                  />
                )}

                {/* Visible price line */}
                {visiblePricePoints.length >= 2 && (
                  <polyline
                    fill="none"
                    stroke="#E6EDF3"
                    strokeWidth={2.4}
                    strokeLinejoin="round"
                    points={pricePolyline}
                  />
                )}

                {/* Current day cursor */}
                <line
                  x1={cursorX}
                  y1={padT}
                  x2={cursorX}
                  y2={priceH - padB}
                  stroke="#00C46A"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
                <circle
                  cx={cursorX}
                  cy={yForPrice(cursorPrice)}
                  r={5}
                  fill="#00C46A"
                  stroke="#0D1117"
                  strokeWidth={2}
                />
              </svg>
            </div>

            {/* Weights over time chart (same X axis) */}
            <div className="rounded-xl border border-[#30363D] bg-[#161B22] p-4">
              <div className="mb-1 flex items-center justify-between text-xs text-[#9DA7B3]">
                <span className="font-semibold uppercase tracking-wider text-[#E6EDF3]">
                  Expert Weights <MathFormula latex="p_t(i)" /> Over Time
                </span>
                <div className="flex gap-3 font-mono">
                  <span className="text-[#00C46A]">▲ Bull</span>
                  <span className="text-[#F85149]">▼ Bear</span>
                  <span className="text-[#D29922]">≈ Trend</span>
                </div>
              </div>

              <svg
                viewBox={`0 0 ${chartW} ${weightH}`}
                className="h-auto w-full"
                aria-label="Expert weights over time chart"
              >
                {[0, 0.5, 1].map((p) => {
                  const y = yForProb(p);
                  return (
                    <g key={p}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={chartW - padR}
                        y2={y}
                        stroke="#30363D"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        fill="#9DA7B3"
                        fontSize={11}
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {Math.round(p * 100)}%
                      </text>
                    </g>
                  );
                })}

                {currentDay >= 1 && (
                  <>
                    <polyline
                      fill="none"
                      stroke="#00C46A"
                      strokeWidth={2.2}
                      points={weightPolylines.bull}
                    />
                    <polyline
                      fill="none"
                      stroke="#F85149"
                      strokeWidth={2.2}
                      points={weightPolylines.bear}
                    />
                    <polyline
                      fill="none"
                      stroke="#D29922"
                      strokeWidth={2.2}
                      points={weightPolylines.trend}
                    />
                  </>
                )}

                <line
                  x1={cursorX}
                  y1={padT}
                  x2={cursorX}
                  y2={weightH - padB}
                  stroke="#00C46A"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
              </svg>
            </div>
          </div>

          {/* Right (~1/3): Large weight bars + right/wrong for current day */}
          <div className="flex flex-col justify-between rounded-xl border border-[#30363D] bg-[#161B22] p-5 lg:col-span-4">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <h2 className={`font-bold text-[#E6EDF3] ${projector ? 'text-2xl' : 'text-lg'}`}>
                  Current Weights <MathFormula latex="p_t" />
                </h2>
                {stage !== 'idle' && currentStep && (
                  <span className="rounded bg-[#0D1117] px-2 py-0.5 font-mono text-[11px] uppercase text-[#D29922]">
                    {stage}
                  </span>
                )}
              </div>
              <p className="mb-5 text-xs text-[#9DA7B3]">
                <MathFormula latex={`\\eta = ${formatFloat(series.eta, 3)}`} /> ·{' '}
                <MathFormula latex={`T = ${series.totalDays}`} /> evaluated days
                {series.skippedDays > 0 ? ` (${series.skippedDays} unchanged skipped)` : ''}
              </p>

              <div className="space-y-5">
                {ANALYST_IDS.map((id) => {
                  const meta = ANALYST_META[id];
                  const pct = shownProbs[id] * 100;
                  const pred = currentStep?.predictions[id];
                  const right =
                    showMoveAndLoss && currentStep ? currentStep.analystLosses[id] === 0 : null;

                  return (
                    <div key={id} data-testid={`real-market-bar-${id}`}>
                      <div className="mb-1.5 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className={`font-mono text-2xl font-bold ${meta.textClass}`}>
                            {meta.symbol}
                          </span>
                          <span
                            className={`font-bold text-[#E6EDF3] ${projector ? 'text-2xl' : 'text-lg'}`}
                          >
                            {meta.name}
                          </span>
                          {pred && (
                            <span className="rounded bg-[#0D1117] px-1.5 py-0.5 font-mono text-xs text-[#9DA7B3]">
                              {pred === 'up' ? '▲' : '▼'}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {right !== null && (
                            <span
                              className={right ? 'text-[#00C46A]' : 'text-[#F85149]'}
                              title={right ? 'Right' : 'Wrong'}
                            >
                              {right ? (
                                <CheckCircleIcon className="h-5 w-5" />
                              ) : (
                                <XCircleIcon className="h-5 w-5" />
                              )}
                            </span>
                          )}
                          <span
                            className={`font-mono font-bold tabular-nums text-[#E6EDF3] ${
                              projector ? 'text-3xl' : 'text-2xl'
                            }`}
                          >
                            {pct.toFixed(1)}%
                          </span>
                        </div>
                      </div>

                      <div className="h-8 w-full overflow-hidden rounded-lg border border-[#30363D] bg-[#0D1117]">
                        <motion.div
                          animate={{ width: `${Math.max(pct, 1)}%` }}
                          transition={reduceMotion ? { duration: 0 } : { duration: 0.2 }}
                          style={{ backgroundColor: meta.accentHex }}
                          className="h-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Playback controls (console only) */}
            {!projector && (
              <div className="mt-6 space-y-3 border-t border-[#30363D] pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={stepBack}
                    disabled={currentDay === 0}
                    className="rounded-lg border border-[#30363D] bg-[#0D1117] px-3 py-2 font-mono text-xs text-[#E6EDF3] hover:border-[#9DA7B3] disabled:opacity-40"
                    title="Step back (←)"
                  >
                    ← Back
                  </button>
                  <button
                    type="button"
                    onClick={triggerSlowStep}
                    disabled={currentDay >= series.totalDays}
                    data-testid="real-market-step-button"
                    className="rounded-lg border border-[#00C46A]/60 bg-[#0E3B2B] px-3 py-2 font-mono text-xs font-bold text-[#00C46A] hover:brightness-125 disabled:opacity-40"
                    title="Slow step (→)"
                  >
                    Slow +1 →
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!playing && currentDay >= series.totalDays) {
                        dispatch({ type: 'SET_REAL_MARKET_DAY', day: 0 });
                      }
                      setPlaying((p) => !p);
                    }}
                    data-testid="real-market-play-button"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#00C46A] px-3.5 py-2 text-xs font-bold text-[#0D1117] hover:brightness-110"
                    title="Play / Pause (P)"
                  >
                    {playing ? (
                      <>
                        <PauseIcon className="h-3.5 w-3.5" /> Pause
                      </>
                    ) : (
                      <>
                        <PlayIcon className="h-3.5 w-3.5" /> Play
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={jumpInstant}
                    data-testid="real-market-instant-button"
                    className="rounded-lg border border-[#D29922]/60 bg-[#47380B] px-3 py-2 font-mono text-xs font-bold text-[#D29922] hover:brightness-125"
                    title="Jump to day T (I)"
                  >
                    Instant (I)
                  </button>
                  <button
                    type="button"
                    onClick={resetInstrument}
                    className="rounded-lg border border-[#30363D] bg-[#0D1117] px-3 py-2 font-mono text-xs text-[#9DA7B3] hover:text-[#E6EDF3]"
                    title="Reset (R)"
                  >
                    Reset
                  </button>
                </div>

                {/* Speed & Day slider */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1 text-xs text-[#9DA7B3]">
                    <span>Speed:</span>
                    {SPEEDS.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setSpeed(sp)}
                        className={`rounded px-2 py-0.5 font-mono text-xs ${
                          speed === sp
                            ? 'bg-[#30363D] font-bold text-[#E6EDF3]'
                            : 'text-[#9DA7B3] hover:text-[#E6EDF3]'
                        }`}
                      >
                        {sp}/s
                      </button>
                    ))}
                  </div>
                  <span className="font-mono text-xs text-[#9DA7B3]">
                    Day {currentDay} / {series.totalDays}
                  </span>
                </div>

                <input
                  type="range"
                  min={0}
                  max={series.totalDays}
                  value={currentDay}
                  onChange={(e) => {
                    setPlaying(false);
                    clearStageTimers();
                    setStage('weights');
                    dispatch({ type: 'SET_REAL_MARKET_DAY', day: Number(e.target.value) });
                  }}
                  aria-label="Replay day slider"
                  className="w-full accent-[#00C46A]"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom metrics strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#30363D] bg-[#161B22] px-5 py-3">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <div className="text-xs uppercase tracking-wider text-[#9DA7B3]">Day</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[#E6EDF3]">
              {currentDay} / {series.totalDays}
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-[#9DA7B3]">Algorithm Loss</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[#E6EDF3]">
              {formatFloat(currentStep?.cumLoss ?? 0, 2)}
            </div>
          </div>
          <div className="flex gap-4 font-mono text-sm">
            <div>
              <span className="text-[#00C46A]">▲ Bull:</span>{' '}
              <strong>{currentStep?.cumAnalystLosses.bull ?? 0}</strong>
            </div>
            <div>
              <span className="text-[#F85149]">▼ Bear:</span>{' '}
              <strong>{currentStep?.cumAnalystLosses.bear ?? 0}</strong>
            </div>
            <div>
              <span className="text-[#D29922]">≈ Trend:</span>{' '}
              <strong>{currentStep?.cumAnalystLosses.trend ?? 0}</strong>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div>
            <div className="text-xs uppercase tracking-wider text-[#9DA7B3]">
              Regret <MathFormula latex="R_t" />
            </div>
            <div
              data-testid="real-market-regret"
              className="font-mono text-3xl font-bold tabular-nums text-[#00C46A]"
            >
              {formatFloat(currentStep?.regret ?? 0, 2)}
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-[#9DA7B3]">
              Bound <MathFormula latex="\sqrt{(T/2)\ln 3}" />
            </div>
            <div className="font-mono text-3xl font-bold tabular-nums text-[#D29922]">
              ≤ {formatFloat(series.bound, 2)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
