import { useState, type ChangeEvent } from 'react';
import { RealMarketMenu } from '../components/RealMarketMenu';
import { APP_TEXT } from '../content/strings';
import {
  createDefaultTeam,
  generateRandomSeed,
  MAX_DAYS,
  MAX_TEAMS,
  MIN_DAYS,
  MIN_TEAMS,
  type AiStrategy,
  type MarketMode,
  type SessionExport,
  type SessionState,
} from '../engine';
import { useGameStore } from '../store/useGameStore';

interface SetupScreenProps {
  session: SessionState;
  projector?: boolean;
}

const STRATEGIES: { value: AiStrategy; label: string }[] = [
  { value: 'greedy', label: 'Greedy (max today loss)' },
  { value: 'regret', label: 'Regret (lookahead)' },
  { value: 'minimax', label: 'Minimax (optimal)' },
];

export function SetupScreen({ session, projector = false }: SetupScreenProps) {
  const dispatch = useGameStore((s) => s.dispatch);
  const importSession = useGameStore((s) => s.importSession);
  const [importError, setImportError] = useState<string | null>(null);

  if (projector) {
    return (
      <div className="flex min-h-[82vh] flex-col items-center justify-center text-center">
        <div className="mb-4 rounded-full border border-[#00C46A]/40 bg-[#0E3B2B] px-5 py-2 font-mono text-lg font-semibold text-[#00C46A]">
          LIVE SEMINAR GAME
        </div>
        <h1 className="text-7xl font-bold tracking-tight text-[#E6EDF3]">{APP_TEXT.title}</h1>
        <p className="mt-4 text-3xl text-[#9DA7B3]">{APP_TEXT.subtitle}</p>
        <p className="mt-12 font-mono text-xl text-[#9DA7B3]">
          Moderator is configuring the session...
        </p>
      </div>
    );
  }

  const { config, instruments } = session;
  const hasMixedModes =
    config.teams.length > 1 && new Set(config.teams.map((t) => t.marketMode)).size > 1;

  const updateTeam = (index: number, patch: { name?: string; marketMode?: MarketMode }) => {
    const next = config.teams.map((t, i) => (i === index ? { ...t, ...patch } : t));
    dispatch({ type: 'UPDATE_CONFIG', config: { teams: next } });
  };

  const addTeam = () => {
    if (config.teams.length >= MAX_TEAMS) return;
    const defaultMode = config.teams[0]?.marketMode ?? 'human';
    const next = [...config.teams, createDefaultTeam(config.teams.length, defaultMode)];
    dispatch({ type: 'UPDATE_CONFIG', config: { teams: next } });
  };

  const removeTeam = (index: number) => {
    if (config.teams.length <= MIN_TEAMS) return;
    const next = config.teams.filter((_, i) => i !== index);
    dispatch({ type: 'UPDATE_CONFIG', config: { teams: next } });
  };

  const setAllTeamsMode = (mode: MarketMode) => {
    const next = config.teams.map((t) => ({ ...t, marketMode: mode }));
    dispatch({ type: 'UPDATE_CONFIG', config: { teams: next } });
  };

  const handleImportSessionJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as SessionExport;
      if (
        !parsed ||
        parsed.version !== 1 ||
        typeof parsed.seed !== 'number' ||
        !Array.isArray(parsed.actionLog)
      ) {
        throw new Error('Invalid session export format.');
      }
      importSession(parsed);
      setImportError(null);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Could not import session JSON.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8" data-testid="setup-screen">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#30363D] pb-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[#E6EDF3]">Session Setup</h1>
          <p className="mt-1 text-sm text-[#9DA7B3]">
            Configure teams, rounds, adversary strategies, and optional Real Market price data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="cursor-pointer rounded-lg border border-[#30363D] bg-[#161B22] px-3.5 py-2 text-sm font-medium text-[#E6EDF3] hover:bg-[#1C222B]">
            Replay Exported JSON
            <input
              type="file"
              accept="application/json,.json"
              onChange={handleImportSessionJson}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={() => dispatch({ type: 'JUMP_TO_REAL_MARKET', instrumentIndex: 0 })}
            disabled={instruments.length === 0}
            data-testid="jump-real-market-button"
            title={
              instruments.length === 0
                ? 'Select or generate at least 1 dataset below first'
                : 'Jump directly to Real Market Replay (skip Rounds 1–3)'
            }
            className="rounded-xl border border-[#00C46A]/60 bg-[#0E3B2B] px-4 py-2.5 text-sm font-bold text-[#00C46A] transition hover:brightness-125 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Replay Real Markets →
          </button>
          <button
            type="button"
            onClick={() => dispatch({ type: 'START_GAME' })}
            data-testid="start-game-button"
            className="rounded-xl bg-[#00C46A] px-6 py-2.5 text-base font-bold text-[#0D1117] transition hover:brightness-110"
          >
            Start Game →
          </button>
        </div>
      </div>

      {importError && (
        <div className="rounded-lg border border-[#F85149]/50 bg-[#4A1A1E] px-4 py-2.5 text-sm text-[#F85149]">
          {importError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Teams Panel */}
        <section className="space-y-4 rounded-xl border border-[#30363D] bg-[#161B22] p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-[#E6EDF3]">
                Teams ({config.teams.length} / {MAX_TEAMS})
              </h2>
              <p className="text-xs text-[#9DA7B3]">
                Recommended: 2–4 teams for a 20–25 min seminar session.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAllTeamsMode('human')}
                className="rounded border border-[#30363D] bg-[#0D1117] px-2.5 py-1 text-xs text-[#9DA7B3] hover:text-[#E6EDF3]"
              >
                All Human
              </button>
              <button
                type="button"
                onClick={() => setAllTeamsMode('ai')}
                className="rounded border border-[#30363D] bg-[#0D1117] px-2.5 py-1 text-xs text-[#9DA7B3] hover:text-[#E6EDF3]"
              >
                All AI
              </button>
              <button
                type="button"
                onClick={addTeam}
                disabled={config.teams.length >= MAX_TEAMS}
                data-testid="add-team-button"
                className="rounded-lg bg-[#00C46A]/20 px-3 py-1 text-xs font-semibold text-[#00C46A] hover:bg-[#00C46A]/30 disabled:opacity-40"
              >
                + Add Team
              </button>
            </div>
          </div>

          {hasMixedModes && (
            <div className="rounded-lg border border-[#D29922]/50 bg-[#47380B]/50 px-3.5 py-2 text-xs text-[#D29922]">
              {APP_TEXT.fairRankingNotice}
            </div>
          )}

          <div className="space-y-2.5">
            {config.teams.map((team, idx) => (
              <div
                key={team.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border border-[#30363D] bg-[#0D1117] p-3"
              >
                <span className="w-7 font-mono text-xs text-[#9DA7B3]">#{idx + 1}</span>
                <input
                  type="text"
                  value={team.name}
                  onChange={(e) => updateTeam(idx, { name: e.target.value })}
                  aria-label={`Team ${idx + 1} name`}
                  data-testid={`team-name-input-${idx}`}
                  className="min-w-[140px] flex-1 rounded-md border border-[#30363D] bg-[#161B22] px-3 py-1.5 text-sm font-medium text-[#E6EDF3] focus:border-[#00C46A] focus:outline-none"
                />
                <div className="flex rounded-md border border-[#30363D] bg-[#161B22] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => updateTeam(idx, { marketMode: 'human' })}
                    data-testid={`team-mode-human-${idx}`}
                    className={`rounded px-2.5 py-1 font-semibold ${
                      team.marketMode === 'human'
                        ? 'bg-[#00C46A] text-[#0D1117]'
                        : 'text-[#9DA7B3] hover:text-[#E6EDF3]'
                    }`}
                  >
                    Human Market
                  </button>
                  <button
                    type="button"
                    onClick={() => updateTeam(idx, { marketMode: 'ai' })}
                    data-testid={`team-mode-ai-${idx}`}
                    className={`rounded px-2.5 py-1 font-semibold ${
                      team.marketMode === 'ai'
                        ? 'bg-[#D29922] text-[#0D1117]'
                        : 'text-[#9DA7B3] hover:text-[#E6EDF3]'
                    }`}
                  >
                    AI Market
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => removeTeam(idx)}
                  disabled={config.teams.length <= MIN_TEAMS}
                  aria-label={`Remove ${team.name}`}
                  className="rounded px-2 py-1 text-xs text-[#9DA7B3] hover:bg-[#4A1A1E] hover:text-[#F85149] disabled:opacity-30"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Round & Adversary Settings */}
        <section className="space-y-4 rounded-xl border border-[#30363D] bg-[#161B22] p-5 lg:col-span-5">
          <h2 className="text-lg font-bold text-[#E6EDF3]">Rounds &amp; Adversary</h2>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="days-per-round" className="text-sm text-[#E6EDF3]">
                Days per round (T)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="days-per-round"
                  type="range"
                  min={MIN_DAYS}
                  max={MAX_DAYS}
                  value={config.daysPerRound}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_CONFIG',
                      config: { daysPerRound: Number(e.target.value) },
                    })
                  }
                  data-testid="days-per-round-slider"
                  className="w-28 accent-[#00C46A]"
                />
                <span className="w-8 text-right font-mono text-lg font-bold text-[#00C46A]">
                  {config.daysPerRound}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 pt-1">
              <label className="flex flex-col gap-1 text-xs text-[#9DA7B3]">
                Round 1 AI Strategy (default: Greedy)
                <select
                  value={config.round1AiStrategy}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_CONFIG',
                      config: { round1AiStrategy: e.target.value as AiStrategy },
                    })
                  }
                  className="rounded-md border border-[#30363D] bg-[#0D1117] px-3 py-2 text-sm text-[#E6EDF3]"
                >
                  {STRATEGIES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs text-[#9DA7B3]">
                Round 2 AI Strategy (default: Minimax)
                <select
                  value={config.round2AiStrategy}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_CONFIG',
                      config: { round2AiStrategy: e.target.value as AiStrategy },
                    })
                  }
                  className="rounded-md border border-[#30363D] bg-[#0D1117] px-3 py-2 text-sm text-[#E6EDF3]"
                >
                  {STRATEGIES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="border-t border-[#30363D] pt-3 space-y-2.5">
              <label className="flex items-center justify-between gap-2 text-sm text-[#E6EDF3]">
                <span>Enable Round 3 (Exponential Weights)</span>
                <input
                  type="checkbox"
                  checked={config.enableRound3}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_CONFIG',
                      config: { enableRound3: e.target.checked },
                    })
                  }
                  data-testid="toggle-round3"
                  className="h-4 w-4 accent-[#00C46A]"
                />
              </label>

              {config.enableRound3 && (
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={config.round3MarketMode}
                    onChange={(e) =>
                      dispatch({
                        type: 'UPDATE_CONFIG',
                        config: { round3MarketMode: e.target.value as MarketMode },
                      })
                    }
                    aria-label="Round 3 market mode"
                    className="rounded-md border border-[#30363D] bg-[#0D1117] px-2.5 py-1.5 text-xs text-[#E6EDF3]"
                  >
                    <option value="human">R3 Market: Human</option>
                    <option value="ai">R3 Market: AI</option>
                  </select>
                  {config.round3MarketMode === 'ai' && (
                    <select
                      value={config.round3AiStrategy}
                      onChange={(e) =>
                        dispatch({
                          type: 'UPDATE_CONFIG',
                          config: { round3AiStrategy: e.target.value as AiStrategy },
                        })
                      }
                      aria-label="Round 3 AI strategy"
                      className="rounded-md border border-[#30363D] bg-[#0D1117] px-2.5 py-1.5 text-xs text-[#E6EDF3]"
                    >
                      {STRATEGIES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <label className="flex items-center justify-between gap-2 text-sm text-[#E6EDF3]">
                <span>Enable Real Market Replay (§6a)</span>
                <input
                  type="checkbox"
                  checked={config.enableRealMarket}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_CONFIG',
                      config: { enableRealMarket: e.target.checked },
                    })
                  }
                  data-testid="toggle-real-market"
                  className="h-4 w-4 accent-[#00C46A]"
                />
              </label>
            </div>

            {/* Random Seed */}
            <div className="border-t border-[#30363D] pt-3">
              <label htmlFor="session-seed" className="block text-xs text-[#9DA7B3]">
                Random Seed (replays identical Round 2 chip draws)
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  id="session-seed"
                  type="number"
                  value={config.seed}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_CONFIG',
                      config: { seed: Number(e.target.value) >>> 0 },
                    })
                  }
                  className="flex-1 rounded-md border border-[#30363D] bg-[#0D1117] px-3 py-1.5 font-mono text-sm text-[#E6EDF3]"
                />
                <button
                  type="button"
                  onClick={() =>
                    dispatch({
                      type: 'UPDATE_CONFIG',
                      config: { seed: generateRandomSeed() },
                    })
                  }
                  className="rounded-md border border-[#30363D] bg-[#0D1117] px-3 py-1.5 text-xs text-[#9DA7B3] hover:text-[#E6EDF3]"
                >
                  Randomize
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Real Market Dataset Menu */}
      {config.enableRealMarket && (
        <RealMarketMenu
          instruments={instruments}
          onChangeInstruments={(next) => dispatch({ type: 'SET_INSTRUMENTS', instruments: next })}
        />
      )}
    </div>
  );
}
