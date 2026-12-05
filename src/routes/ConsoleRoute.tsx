import { useEffect, useRef, useState } from 'react';
import {
  FullscreenIcon,
  KeyboardIcon,
  MonitorIcon,
  NotesIcon,
  TrophyIcon,
  UndoIcon,
} from '../components/Icons';
import {
  ModeratorNotesDrawer,
  ScoreboardOverlay,
  ShortcutHelpModal,
} from '../components/ModeratorChrome';
import { ScreenRouter } from '../components/ScreenRouter';
import { APP_TEXT } from '../content/strings';
import {
  createSyntheticInstruments,
  evaluateRealMarketSeries,
  getActiveTeam,
  getActiveTeamRoundState,
  getAllocationMode,
  validateChips,
  type ChipAllocation,
} from '../engine';
import { useGameStore } from '../store/useGameStore';

function toggleFullscreen(): void {
  if (typeof document === 'undefined') return;
  if (!document.fullscreenElement) {
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  } else {
    void document.exitFullscreen?.().catch(() => undefined);
  }
}

export function ConsoleRoute() {
  const session = useGameStore((s) => s.session);
  const syncedUi = useGameStore((s) => s.syncedUi);
  const dispatch = useGameStore((s) => s.dispatch);
  const presentationMode = useGameStore((s) => s.presentationMode);
  const togglePresentationMode = useGameStore((s) => s.togglePresentationMode);
  const notesOpen = useGameStore((s) => s.notesOpen);
  const toggleNotesOpen = useGameStore((s) => s.toggleNotesOpen);
  const setNotesOpen = useGameStore((s) => s.setNotesOpen);
  const shortcutHelpOpen = useGameStore((s) => s.shortcutHelpOpen);
  const toggleShortcutHelp = useGameStore((s) => s.toggleShortcutHelp);
  const setShortcutHelpOpen = useGameStore((s) => s.setShortcutHelpOpen);
  const toggleScoreboardOverlay = useGameStore((s) => s.toggleScoreboardOverlay);
  const setScoreboardOverlayOpen = useGameStore((s) => s.setScoreboardOverlayOpen);
  const demoMode = useGameStore((s) => s.demoMode);
  const demoPaused = useGameStore((s) => s.demoPaused);
  const setDemoMode = useGameStore((s) => s.setDemoMode);
  const toggleDemoPaused = useGameStore((s) => s.toggleDemoPaused);
  const initSync = useGameStore((s) => s.initSync);

  const [confirmReset, setConfirmReset] = useState(false);
  const demoInitializedRef = useRef(false);

  // Initialize BroadcastChannel / storage sync
  useEffect(() => initSync('console'), [initSync]);

  // Detect ?demo=1 on mount
  useEffect(() => {
    if (demoInitializedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('demo') === '1') {
      demoInitializedRef.current = true;
      setDemoMode(true);
      dispatch({ type: 'RESET_SESSION', seed: 20261205 });
      dispatch({ type: 'SET_INSTRUMENTS', instruments: createSyntheticInstruments() });
      dispatch({
        type: 'UPDATE_CONFIG',
        config: {
          daysPerRound: 4,
          teams: [
            { id: 'team-1', name: 'Team Alpha', marketMode: 'ai' },
            { id: 'team-2', name: 'Team Beta', marketMode: 'ai' },
          ],
          enableRound3: true,
          round3MarketMode: 'ai',
          round3AiStrategy: 'greedy',
          enableRealMarket: true,
        },
      });
      dispatch({ type: 'START_GAME' });
    }
  }, [dispatch, setDemoMode]);

  // Demo Mode autonomous loop
  useEffect(() => {
    if (!demoMode || demoPaused) return;
    if (session.screen === 'end') return;

    const timer = window.setTimeout(() => {
      if (session.screen === 'setup') {
        dispatch({ type: 'START_GAME' });
        return;
      }
      if (session.screen === 'intro' || session.screen === 'round-summary') {
        dispatch({ type: 'NEXT_STEP' });
        return;
      }
      if (session.screen === 'day') {
        if (session.turnPhase === 'place-chips') {
          const teamRound = getActiveTeamRoundState(session);
          const round = session.currentRound;
          let chips: ChipAllocation;
          if (round === 1) {
            const pick = (session.currentDay + session.currentTeamIndex) % 3;
            chips =
              pick === 0
                ? { bull: 10, bear: 0, trend: 0 }
                : pick === 1
                  ? { bull: 0, bear: 10, trend: 0 }
                  : { bull: 0, bear: 0, trend: 10 };
          } else {
            // Simple adaptive demo heuristic: weight analysts with lower running loss
            const losses = teamRound?.cumAnalystLossesTenths ?? { bull: 0, bear: 0, trend: 0 };
            const invB = Math.exp(-0.5 * (losses.bull / 10));
            const invR = Math.exp(-0.5 * (losses.bear / 10));
            const invT = Math.exp(-0.5 * (losses.trend / 10));
            const sum = invB + invR + invT;
            const b = Math.round((invB / sum) * 10);
            const r = Math.min(10 - b, Math.round((invR / sum) * 10));
            const t = Math.max(0, 10 - b - r);
            chips = { bull: b, bear: r, trend: t };
          }
          dispatch({ type: 'LOCK_CHIPS', chips });
        } else if (session.turnPhase === 'day-result') {
          dispatch({ type: 'NEXT_STEP' });
        }
        return;
      }
      if (session.screen === 'hedge') {
        if (session.round3Phase !== 'market-move') {
          dispatch({ type: 'NEXT_STEP' });
        }
        return;
      }
      if (session.screen === 'real-market') {
        const inst = session.instruments[session.realMarketIndex];
        if (!inst) {
          dispatch({ type: 'NEXT_STEP' });
          return;
        }
        const evaluated = evaluateRealMarketSeries(inst);
        const curDay = session.realMarketDays[session.realMarketIndex] ?? 0;
        if (curDay < evaluated.totalDays) {
          dispatch({ type: 'SET_REAL_MARKET_DAY', day: evaluated.totalDays });
        } else if (session.realMarketIndex < session.instruments.length - 1) {
          dispatch({ type: 'SET_REAL_MARKET_INSTRUMENT', index: session.realMarketIndex + 1 });
        } else {
          dispatch({ type: 'NEXT_STEP' });
        }
        return;
      }
      if (session.screen === 'debrief') {
        dispatch({ type: 'NEXT_STEP' });
      }
    }, 900);

    return () => window.clearTimeout(timer);
  }, [demoMode, demoPaused, session, dispatch]);

  // Global & Day/Hedge keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 'Escape') {
        if (shortcutHelpOpen) {
          e.preventDefault();
          setShortcutHelpOpen(false);
          return;
        }
        if (syncedUi.scoreboardOverlayOpen) {
          e.preventDefault();
          setScoreboardOverlayOpen(false);
          return;
        }
        if (notesOpen) {
          e.preventDefault();
          setNotesOpen(false);
          return;
        }
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        toggleShortcutHelp();
        return;
      }

      if (shortcutHelpOpen) {
        return;
      }

      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      if (e.key === 's' || e.key === 'S') {
        if (session.screen !== 'setup') {
          e.preventDefault();
          toggleScoreboardOverlay();
        }
        return;
      }

      if (syncedUi.scoreboardOverlayOpen) {
        return;
      }

      // Day screen specific keys
      if (session.screen === 'day') {
        if (session.turnPhase === 'place-chips') {
          if (e.key === '1') {
            e.preventDefault();
            dispatch({ type: 'ADD_CHIP', analyst: 'bull' });
            return;
          }
          if (e.key === '2') {
            e.preventDefault();
            dispatch({ type: 'ADD_CHIP', analyst: 'bear' });
            return;
          }
          if (e.key === '3') {
            e.preventDefault();
            dispatch({ type: 'ADD_CHIP', analyst: 'trend' });
            return;
          }
          if (e.key === 'Backspace') {
            e.preventDefault();
            dispatch({ type: 'REMOVE_LAST_CHIP' });
            return;
          }
          if (e.key === 'a' || e.key === 'A') {
            e.preventDefault();
            dispatch({ type: 'ALL_IN_ANALYST', analyst: session.selectedAnalyst });
            return;
          }
          if (e.key === 'Enter') {
            const mode = getAllocationMode(session.currentRound);
            if (validateChips(session.draftChips, mode).valid) {
              e.preventDefault();
              dispatch({ type: 'LOCK_CHIPS' });
            }
            return;
          }
        } else if (session.turnPhase === 'market-move') {
          const team = getActiveTeam(session);
          if (team?.marketMode === 'human') {
            if (e.key === 'u' || e.key === 'U') {
              e.preventDefault();
              dispatch({ type: 'MARKET_MOVE', move: 'up' });
              return;
            }
            if (e.key === 'd' || e.key === 'D') {
              e.preventDefault();
              dispatch({ type: 'MARKET_MOVE', move: 'down' });
              return;
            }
          }
        } else if (session.turnPhase === 'day-result') {
          if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'Enter') {
            e.preventDefault();
            dispatch({ type: 'NEXT_STEP' });
            return;
          }
        }
        return;
      }

      // Hedge screen specific keys
      if (session.screen === 'hedge') {
        if (session.round3Phase === 'market-move' && session.config.round3MarketMode === 'human') {
          if (e.key === 'u' || e.key === 'U') {
            e.preventDefault();
            dispatch({ type: 'HEDGE_MARKET_MOVE', move: 'up' });
            return;
          }
          if (e.key === 'd' || e.key === 'D') {
            e.preventDefault();
            dispatch({ type: 'HEDGE_MARKET_MOVE', move: 'down' });
            return;
          }
        } else if (session.round3Phase !== 'market-move') {
          if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'Enter') {
            e.preventDefault();
            dispatch({ type: 'NEXT_STEP' });
            return;
          }
        }
        return;
      }

      // Global navigation on Intro / Round Summary / Debrief / End
      if (session.screen !== 'setup' && session.screen !== 'real-market') {
        if (e.key === ' ' || e.key === 'ArrowRight') {
          e.preventDefault();
          dispatch({ type: 'NEXT_STEP' });
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          dispatch({ type: 'PREV_STEP' });
          return;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    session,
    syncedUi.scoreboardOverlayOpen,
    shortcutHelpOpen,
    notesOpen,
    dispatch,
    toggleShortcutHelp,
    setShortcutHelpOpen,
    toggleScoreboardOverlay,
    setScoreboardOverlayOpen,
    setNotesOpen,
  ]);

  const openProjectorWindow = () => {
    window.open('/screen', 'beat-the-market-projector', 'noopener=no');
  };

  return (
    <div
      className={`flex min-h-screen flex-col bg-[#0D1117] text-[#E6EDF3] terminal-grid ${
        presentationMode ? 'projector-mode' : ''
      }`}
    >
      {/* Moderator Toolbar (hidden in Presentation Mode) */}
      {!presentationMode ? (
        <header className="sticky top-0 z-30 border-b border-[#30363D] bg-[#0D1117]/95 backdrop-blur">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex items-center gap-3">
              <span className="font-mono text-sm font-bold tracking-tight text-[#00C46A]">
                ▲ BEAT THE MARKET
              </span>
              <span className="hidden rounded bg-[#161B22] px-2 py-0.5 font-mono text-xs text-[#9DA7B3] sm:inline">
                Seed {session.config.seed}
              </span>
              {demoMode && (
                <div className="flex items-center gap-1.5 rounded-md border border-[#D29922]/50 bg-[#47380B] px-2.5 py-0.5 text-xs font-semibold text-[#D29922]">
                  <span>DEMO</span>
                  <button
                    type="button"
                    onClick={toggleDemoPaused}
                    className="underline hover:text-[#E6EDF3]"
                  >
                    {demoPaused ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDemoMode(false)}
                    className="ml-1 underline hover:text-[#E6EDF3]"
                  >
                    Stop
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => dispatch({ type: 'UNDO' })}
                disabled={session.actionLog.length === 0}
                data-testid="undo-button"
                title="Undo last action"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#30363D] bg-[#161B22] px-2.5 py-1.5 text-xs font-medium text-[#E6EDF3] hover:border-[#9DA7B3] disabled:opacity-35"
              >
                <UndoIcon className="h-3.5 w-3.5" />
                <span>Undo</span>
              </button>

              {session.instruments.length > 0 && session.screen !== 'real-market' && (
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'JUMP_TO_REAL_MARKET' })}
                  data-testid="toolbar-real-market-button"
                  title="Switch directly to Real Market Replay"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#00C46A]/50 bg-[#0E3B2B] px-2.5 py-1.5 text-xs font-semibold text-[#00C46A] hover:brightness-125"
                >
                  <span>Real Markets</span>
                </button>
              )}

              {session.screen !== 'setup' && (
                <button
                  type="button"
                  onClick={toggleScoreboardOverlay}
                  title="Scoreboard overlay (S)"
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                    syncedUi.scoreboardOverlayOpen
                      ? 'border-[#00C46A] bg-[#0E3B2B] text-[#00C46A]'
                      : 'border-[#30363D] bg-[#161B22] text-[#E6EDF3] hover:border-[#9DA7B3]'
                  }`}
                >
                  <TrophyIcon className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Scoreboard</span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleNotesOpen}
                title="Moderator talking points"
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                  notesOpen
                    ? 'border-[#D29922] bg-[#47380B] text-[#D29922]'
                    : 'border-[#30363D] bg-[#161B22] text-[#E6EDF3] hover:border-[#9DA7B3]'
                }`}
              >
                <NotesIcon className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Notes</span>
              </button>

              <button
                type="button"
                onClick={togglePresentationMode}
                title="Hide moderator controls (single-window presentation)"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#30363D] bg-[#161B22] px-2.5 py-1.5 text-xs font-medium text-[#E6EDF3] hover:border-[#9DA7B3]"
              >
                <span>Presentation</span>
              </button>

              <button
                type="button"
                onClick={openProjectorWindow}
                title="Open clean projector window at /screen"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#30363D] bg-[#161B22] px-2.5 py-1.5 text-xs font-medium text-[#E6EDF3] hover:border-[#00C46A] hover:text-[#00C46A]"
              >
                <MonitorIcon className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Projector View</span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                title="Fullscreen (F)"
                className="inline-flex items-center rounded-lg border border-[#30363D] bg-[#161B22] p-1.5 text-[#9DA7B3] hover:text-[#E6EDF3]"
              >
                <FullscreenIcon className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={toggleShortcutHelp}
                title="Keyboard shortcuts (?)"
                className="inline-flex items-center rounded-lg border border-[#30363D] bg-[#161B22] p-1.5 text-[#9DA7B3] hover:text-[#E6EDF3]"
              >
                <KeyboardIcon className="h-4 w-4" />
              </button>

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="rounded-lg border border-[#30363D] bg-[#161B22] px-2.5 py-1.5 text-xs text-[#9DA7B3] hover:border-[#F85149]/60 hover:text-[#F85149]"
                >
                  Reset
                </button>
              ) : (
                <div className="flex items-center gap-1 rounded-lg border border-[#F85149]/60 bg-[#4A1A1E] px-2 py-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      setDemoMode(false);
                      dispatch({ type: 'RESET_SESSION' });
                    }}
                    className="font-bold text-[#F85149] hover:underline"
                  >
                    Confirm Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="ml-1 text-[#9DA7B3] hover:text-[#E6EDF3]"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
      ) : (
        <button
          type="button"
          onClick={togglePresentationMode}
          className="fixed right-3 top-3 z-40 rounded-lg border border-[#30363D] bg-[#161B22]/80 px-3 py-1.5 text-xs text-[#9DA7B3] opacity-40 transition hover:opacity-100 hover:text-[#E6EDF3]"
        >
          Exit Presentation
        </button>
      )}

      {/* Main Content */}
      <main className="flex-1 px-4 py-4 sm:px-6">
        <ScreenRouter session={session} projector={presentationMode} />
      </main>

      {/* Persistent non-financial-advice disclaimer on every screen */}
      <footer
        data-testid="financial-disclaimer"
        className="border-t border-[#30363D]/60 bg-[#0D1117]/90 px-4 py-2 text-center font-mono text-xs text-[#9DA7B3]"
      >
        {APP_TEXT.financialAdviceDisclaimer}
      </footer>

      {/* Overlays & Drawers */}
      {!presentationMode && (
        <ModeratorNotesDrawer
          screen={session.screen}
          open={notesOpen}
          onClose={() => setNotesOpen(false)}
        />
      )}
      <ShortcutHelpModal open={shortcutHelpOpen} onClose={() => setShortcutHelpOpen(false)} />
      <ScoreboardOverlay
        session={session}
        open={syncedUi.scoreboardOverlayOpen}
        projector={presentationMode}
        onClose={() => setScoreboardOverlayOpen(false)}
      />
    </div>
  );
}
