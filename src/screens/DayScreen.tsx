import { useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { AnalystCard } from '../components/AnalystCard';
import { ChipBoard } from '../components/ChipBoard';
import { MarketPanel } from '../components/MarketPanel';
import { ResultStrip } from '../components/ResultStrip';
import { APP_TEXT } from '../content/strings';
import {
  ANALYST_IDS,
  chooseAiMarketMove,
  getActiveTeam,
  getActiveTeamRoundState,
  getAllPredictions,
  getAllocationMode,
  type AnalystId,
  type SessionState,
} from '../engine';
import { useGameStore } from '../store/useGameStore';

interface DayScreenProps {
  session: SessionState;
  projector?: boolean;
}

export function DayScreen({ session, projector = false }: DayScreenProps) {
  const dispatch = useGameStore((s) => s.dispatch);
  const aiThinking = useGameStore((s) => s.syncedUi.aiThinking);
  const setAiThinking = useGameStore((s) => s.setAiThinking);
  const demoMode = useGameStore((s) => s.demoMode);
  const reduceMotion = useReducedMotion();

  const [highlightedSlot, setHighlightedSlot] = useState<number | null>(null);
  const [drawAnimating, setDrawAnimating] = useState(false);

  const team = getActiveTeam(session);
  const teamRound = getActiveTeamRoundState(session);
  const round = session.currentRound === 1 ? 1 : 2;
  const mode = getAllocationMode(round);
  const aiStrategy =
    round === 1 ? session.config.round1AiStrategy : session.config.round2AiStrategy;

  const latestRecord =
    session.turnPhase === 'day-result' && teamRound
      ? teamRound.history[teamRound.history.length - 1]
      : undefined;

  // Round 2 chip-draw highlight sweep animation across slots 0..9 landing on drawnChipIndex
  useEffect(() => {
    if (round !== 2 || !latestRecord || latestRecord.drawnChipIndex === undefined) {
      setHighlightedSlot(null);
      setDrawAnimating(false);
      return;
    }

    const targetSlot = latestRecord.drawnChipIndex;
    if (reduceMotion) {
      setHighlightedSlot(targetSlot);
      setDrawAnimating(false);
      return;
    }

    const delays = [0, 45, 95, 150, 210, 275, 345, 425, 515, 620, 740];
    const totalSteps = delays.length;
    const startSlot = (targetSlot - (totalSteps - 1) + 100) % 10;

    setDrawAnimating(true);
    const timers: number[] = [];

    delays.forEach((delay, idx) => {
      const slot = (startSlot + idx) % 10;
      const isLast = idx === totalSteps - 1;
      timers.push(
        window.setTimeout(() => {
          setHighlightedSlot(slot);
          if (isLast) {
            setDrawAnimating(false);
          }
        }, delay),
      );
    });

    return () => {
      for (const t of timers) {
        window.clearTimeout(t);
      }
    };
  }, [round, latestRecord, reduceMotion]);

  // Trigger AI market move after ~950ms thinking pause (console only!)
  useEffect(() => {
    if (projector) return;
    if (!team || !teamRound) return;
    if (session.turnPhase !== 'market-move' || team.marketMode !== 'ai') {
      if (aiThinking) setAiThinking(false);
      return;
    }

    setAiThinking(true);
    const delay = demoMode ? 350 : 950;
    const timer = window.setTimeout(() => {
      const decision = chooseAiMarketMove({
        strategy: aiStrategy,
        chips: session.draftChips,
        day: session.currentDay,
        totalDays: session.config.daysPerRound,
        cumTeamLossTenths: teamRound.cumTeamLossTenths,
        cumAnalystLossesTenths: teamRound.cumAnalystLossesTenths,
        lastMarketMove: teamRound.lastMarketMove,
        mode,
      });
      setAiThinking(false);
      dispatch({ type: 'MARKET_MOVE', move: decision.move, reason: decision.reason });
    }, delay);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    projector,
    team,
    teamRound,
    session.turnPhase,
    session.draftChips,
    session.currentDay,
    session.config.daysPerRound,
    aiStrategy,
    mode,
    demoMode,
    dispatch,
    setAiThinking,
    aiThinking,
  ]);

  if (!team || !teamRound) {
    return null;
  }

  const predictions = latestRecord
    ? latestRecord.predictions
    : getAllPredictions(teamRound.lastMarketMove);

  const regretSeries = teamRound.history.map((h) => h.regretTenths / 10);

  const isLastTeam = session.currentTeamIndex >= session.config.teams.length - 1;
  const isLastDay = session.currentDay >= session.config.daysPerRound;
  const nextLabel = !isLastTeam
    ? `Next Team (${session.config.teams[session.currentTeamIndex + 1]?.name ?? ''}) →`
    : !isLastDay
      ? `Next Day (Day ${session.currentDay + 1}) →`
      : `Round ${round} Scoreboard →`;

  const handleMoveChip = (from: AnalystId | 'tray', to: AnalystId) => {
    if (mode === 'all-in') {
      dispatch({ type: 'ALL_IN_ANALYST', analyst: to });
      return;
    }
    if (from === 'tray') {
      dispatch({ type: 'ADD_CHIP', analyst: to });
    } else if (from !== to && session.draftChips[from] > 0) {
      dispatch({ type: 'REMOVE_CHIP', analyst: from });
      dispatch({ type: 'ADD_CHIP', analyst: to });
    }
  };

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-4" data-testid="day-screen">
      {/* Top status bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#30363D] bg-[#161B22] px-5 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`rounded-md px-2.5 py-1 font-mono text-xs font-bold uppercase ${
              round === 1 ? 'bg-[#4A1A1E] text-[#F85149]' : 'bg-[#0E3B2B] text-[#00C46A]'
            }`}
          >
            {round === 1 ? APP_TEXT.round1Title : APP_TEXT.round2Title}
          </span>
          <span
            className={`font-mono font-bold text-[#E6EDF3] ${projector ? 'text-2xl' : 'text-lg'}`}
            data-testid="day-counter"
          >
            Day {session.currentDay} / {session.config.daysPerRound}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase tracking-wider text-[#9DA7B3]">Active Team</span>
            <span
              data-testid="active-team-name"
              className={`rounded-lg border border-[#00C46A]/50 bg-[#0E3B2B] px-3 py-1 font-bold text-[#E6EDF3] ${
                projector ? 'text-2xl' : 'text-base'
              }`}
            >
              {team.name}
            </span>
          </div>

          {/* Progress dots across days */}
          <div className="hidden items-center gap-1.5 sm:flex" aria-label="Day progress">
            {Array.from({ length: session.config.daysPerRound }).map((_, idx) => {
              const d = idx + 1;
              const done =
                d < session.currentDay ||
                (d === session.currentDay && session.turnPhase === 'day-result');
              const active = d === session.currentDay;
              return (
                <span
                  key={d}
                  className={`h-2.5 w-2.5 rounded-full transition ${
                    done
                      ? 'bg-[#00C46A]'
                      : active
                        ? 'bg-[#D29922] ring-2 ring-[#D29922]/40'
                        : 'bg-[#30363D]'
                  }`}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Round rule banner */}
      <div
        className={`rounded-xl border px-4 py-2.5 font-medium ${
          projector ? 'text-xl' : 'text-sm'
        } ${
          round === 1
            ? 'border-[#F85149]/40 bg-[#4A1A1E]/40 text-[#E6EDF3]'
            : 'border-[#00C46A]/40 bg-[#0E3B2B]/40 text-[#E6EDF3]'
        }`}
      >
        {round === 1 ? APP_TEXT.round1Banner : APP_TEXT.round2Banner}
      </div>

      {/* Main 3-column trading-day grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Analyst cards */}
        <div className="space-y-3 lg:col-span-4">
          {ANALYST_IDS.map((id) => {
            const outcome = latestRecord
              ? latestRecord.analystLossesTenths[id] === 0
                ? 'right'
                : 'wrong'
              : null;
            const trendSubtitle =
              id === 'trend'
                ? teamRound.lastMarketMove && !latestRecord
                  ? `Yesterday was ${teamRound.lastMarketMove.toUpperCase()}`
                  : latestRecord && teamRound.history.length >= 2
                    ? `Followed Day ${latestRecord.day - 1} (${teamRound.history[teamRound.history.length - 2]?.marketMove.toUpperCase()})`
                    : 'Day 1 default: UP'
                : undefined;

            return (
              <AnalystCard
                key={id}
                analystId={id}
                prediction={predictions[id]}
                runningLossTenths={teamRound.cumAnalystLossesTenths[id]}
                outcome={outcome}
                selected={
                  !projector &&
                  session.turnPhase === 'place-chips' &&
                  session.selectedAnalyst === id
                }
                onSelect={
                  !projector && session.turnPhase === 'place-chips'
                    ? () => dispatch({ type: 'SELECT_ANALYST', analyst: id })
                    : undefined
                }
                projector={projector}
                subtitle={trendSubtitle}
              />
            );
          })}
        </div>

        {/* Center: Chip Board */}
        <div className="lg:col-span-4">
          <ChipBoard
            chips={latestRecord ? latestRecord.chips : session.draftChips}
            mode={mode}
            selectedAnalyst={session.selectedAnalyst}
            locked={session.turnPhase !== 'place-chips'}
            marketResolved={session.turnPhase === 'day-result'}
            highlightedSlot={highlightedSlot}
            drawnFinal={
              round === 2 &&
              session.turnPhase === 'day-result' &&
              !drawAnimating &&
              highlightedSlot !== null
            }
            drawnAnalyst={latestRecord?.drawnAnalyst}
            readOnly={projector}
            projector={projector}
            onSelectAnalyst={(id) => dispatch({ type: 'SELECT_ANALYST', analyst: id })}
            onAddChip={(id) => dispatch({ type: 'ADD_CHIP', analyst: id })}
            onRemoveChip={(id) => dispatch({ type: 'REMOVE_CHIP', analyst: id })}
            onAllIn={(id) => dispatch({ type: 'ALL_IN_ANALYST', analyst: id })}
            onClear={() => dispatch({ type: 'CLEAR_DRAFT_CHIPS' })}
            onLockIn={() => dispatch({ type: 'LOCK_CHIPS' })}
            onMoveChip={handleMoveChip}
          />
        </div>

        {/* Right: Market Panel */}
        <div className="lg:col-span-4">
          <MarketPanel
            marketMode={team.marketMode}
            aiStrategy={aiStrategy}
            readyForMove={session.turnPhase === 'market-move'}
            aiThinking={aiThinking}
            revealedMove={latestRecord?.marketMove ?? null}
            revealedReason={latestRecord?.marketReason}
            readOnly={projector}
            projector={projector}
            onMove={(move) => dispatch({ type: 'MARKET_MOVE', move })}
          />
        </div>
      </div>

      {/* Animated Result Strip */}
      {latestRecord && (
        <ResultStrip
          record={latestRecord}
          regretSeries={regretSeries}
          totalDays={session.config.daysPerRound}
          round={round}
          drawing={round === 2 && drawAnimating}
          projector={projector}
          readOnly={projector}
          nextLabel={nextLabel}
          onNext={() => dispatch({ type: 'NEXT_STEP' })}
        />
      )}
    </div>
  );
}
