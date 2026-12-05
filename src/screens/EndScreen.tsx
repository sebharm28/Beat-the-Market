import { useState } from 'react';
import { MathFormula } from '../components/MathFormula';
import { Scoreboard } from '../components/Scoreboard';
import {
  exportScoreboardCsv,
  exportSessionJson,
  getScoreboardRows,
  type RoundNumber,
  type SessionState,
} from '../engine';
import { useGameStore } from '../store/useGameStore';

interface EndScreenProps {
  session: SessionState;
  projector?: boolean;
}

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function EndScreen({ session, projector = false }: EndScreenProps) {
  const dispatch = useGameStore((s) => s.dispatch);
  const [confirmNewGame, setConfirmNewGame] = useState(false);

  const r1Rows = getScoreboardRows(session, 1);
  const r2Rows = getScoreboardRows(session, 2);
  const r3Rows = session.config.enableRound3 ? getScoreboardRows(session, 3) : [];
  const defaultTab: RoundNumber = session.config.enableRound3 && r3Rows.length > 0 ? 3 : 2;
  const [activeTab, setActiveTab] = useState<RoundNumber>(defaultTab);

  const shownRows = activeTab === 1 ? r1Rows : activeTab === 2 ? r2Rows : r3Rows;

  const handleExportJson = () => {
    const payload = exportSessionJson(session);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(
      `beat-the-market-session-${stamp}.json`,
      JSON.stringify(payload, null, 2),
      'application/json',
    );
  };

  const handleExportCsv = () => {
    const csv = exportScoreboardCsv(session);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(`beat-the-market-scoreboard-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 py-4" data-testid="end-screen">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#30363D] pb-4">
        <div>
          <div className="font-mono text-sm uppercase tracking-widest text-[#00C46A]">
            Session Complete · Seed {session.config.seed}
          </div>
          <h1 className={`font-bold text-[#E6EDF3] ${projector ? 'text-5xl' : 'text-4xl'}`}>
            Final Standings
          </h1>
        </div>

        {!projector && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportJson}
              data-testid="export-json-button"
              className="rounded-lg border border-[#30363D] bg-[#161B22] px-4 py-2.5 text-sm font-semibold text-[#E6EDF3] hover:border-[#00C46A] hover:text-[#00C46A]"
            >
              Export Session (JSON)
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              data-testid="export-csv-button"
              className="rounded-lg border border-[#30363D] bg-[#161B22] px-4 py-2.5 text-sm font-semibold text-[#E6EDF3] hover:border-[#00C46A] hover:text-[#00C46A]"
            >
              Export Scoreboard (CSV)
            </button>
            {!confirmNewGame ? (
              <button
                type="button"
                onClick={() => setConfirmNewGame(true)}
                data-testid="new-game-button"
                className="rounded-lg bg-[#00C46A] px-5 py-2.5 text-sm font-bold text-[#0D1117] hover:brightness-110"
              >
                New Game
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-[#F85149]/50 bg-[#4A1A1E] px-3 py-1.5">
                <span className="text-xs text-[#E6EDF3]">Reset session?</span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmNewGame(false);
                    dispatch({ type: 'RESET_SESSION' });
                  }}
                  data-testid="confirm-new-game-button"
                  className="rounded bg-[#F85149] px-2.5 py-1 text-xs font-bold text-[#0D1117]"
                >
                  Yes, Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmNewGame(false)}
                  className="rounded px-2 py-1 text-xs text-[#9DA7B3] hover:text-[#E6EDF3]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Round tabs */}
      <div className="flex flex-wrap gap-2">
        {([1, 2, ...(session.config.enableRound3 ? [3] : [])] as RoundNumber[]).map((r) => (
          <button
            key={r}
            type="button"
            disabled={projector}
            onClick={() => setActiveTab(r)}
            className={`rounded-lg border px-4 py-2 text-sm font-semibold transition ${
              activeTab === r
                ? 'border-[#00C46A] bg-[#0E3B2B] text-[#00C46A]'
                : 'border-[#30363D] bg-[#161B22] text-[#9DA7B3] hover:text-[#E6EDF3]'
            }`}
          >
            {r === 1
              ? 'Round 1: All In'
              : r === 2
                ? 'Round 2: Diversify'
                : 'Round 3: Teams vs. Algorithm'}
          </button>
        ))}
      </div>

      <Scoreboard rows={shownRows} totalDays={session.config.daysPerRound} projector={projector} />

      <div className="rounded-xl border border-[#30363D] bg-[#161B22] p-5 text-sm text-[#9DA7B3]">
        <strong className="text-[#E6EDF3]">Takeaway:</strong> Deterministic play lets an adaptive
        market force linear regret{' '}
        <span className="text-[#E6EDF3]">
          <MathFormula latex="R_T \ge T/2" />
        </span>{' '}
        (Thm. 4.7). Randomization combined with adaptive Exponential Weights (Alg. 4.8) achieves
        sublinear regret{' '}
        <span className="text-[#E6EDF3]">
          <MathFormula latex="R_T \le \sqrt{(T/2)\ln N}" />
        </span>{' '}
        (Thm. 4.10) against any sequence of market moves.
      </div>
    </div>
  );
}
