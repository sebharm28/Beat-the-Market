import { useState } from 'react';
import { KEYBOARD_SHORTCUTS, MODERATOR_NOTES } from '../content/strings';
import { getScoreboardRows, type RoundNumber, type ScreenId, type SessionState } from '../engine';
import { Scoreboard } from './Scoreboard';

interface ModeratorNotesDrawerProps {
  screen: ScreenId;
  open: boolean;
  onClose: () => void;
}

export function ModeratorNotesDrawer({ screen, open, onClose }: ModeratorNotesDrawerProps) {
  if (!open) return null;
  const notes = MODERATOR_NOTES[screen] ?? [];

  return (
    <aside
      aria-label="Moderator notes"
      className="fixed bottom-4 right-4 z-40 w-96 max-w-[90vw] rounded-xl border border-[#D29922]/50 bg-[#161B22]/95 p-4 shadow-2xl backdrop-blur"
    >
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[#D29922]">
          Moderator Notes · {screen}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-0.5 text-xs text-[#9DA7B3] hover:bg-[#30363D] hover:text-[#E6EDF3]"
        >
          Close
        </button>
      </div>
      <ul className="space-y-2 text-sm text-[#E6EDF3]">
        {notes.map((line, i) => (
          <li key={i} className="flex gap-2">
            <span className="text-[#D29922]">•</span>
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

interface ShortcutHelpModalProps {
  open: boolean;
  onClose: () => void;
}

export function ShortcutHelpModal({ open, onClose }: ShortcutHelpModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-[#30363D] bg-[#161B22] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold text-[#E6EDF3]">Keyboard Shortcuts</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#30363D] px-3 py-1 text-sm text-[#9DA7B3] hover:text-[#E6EDF3]"
          >
            Esc
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {KEYBOARD_SHORTCUTS.map((item, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between rounded-lg border border-[#30363D] bg-[#0D1117] px-3 py-2"
            >
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[#9DA7B3]">
                  {item.scope}
                </div>
                <div className="text-sm text-[#E6EDF3]">{item.desc}</div>
              </div>
              <kbd className="ml-2 shrink-0 rounded border border-[#30363D] bg-[#161B22] px-2 py-1 font-mono text-xs font-semibold text-[#00C46A]">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface ScoreboardOverlayProps {
  session: SessionState;
  open: boolean;
  projector?: boolean;
  onClose: () => void;
}

export function ScoreboardOverlay({
  session,
  open,
  projector = false,
  onClose,
}: ScoreboardOverlayProps) {
  const [selectedRound, setSelectedRound] = useState<RoundNumber>(session.currentRound);

  if (!open) return null;

  const activeRound =
    selectedRound === 3 && !session.config.enableRound3 ? 2 : selectedRound;
  const rows = getScoreboardRows(session, activeRound);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
      onClick={projector ? undefined : onClose}
    >
      <div
        className="w-full max-w-5xl rounded-2xl border border-[#30363D] bg-[#0D1117] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-bold text-[#E6EDF3]">Live Scoreboard</h2>
            {!projector && (
              <div className="flex gap-1 rounded-lg border border-[#30363D] bg-[#161B22] p-1">
                {([1, 2, ...(session.config.enableRound3 ? [3] : [])] as RoundNumber[]).map(
                  (r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setSelectedRound(r)}
                      className={`rounded-md px-3 py-1 text-xs font-semibold ${
                        activeRound === r
                          ? 'bg-[#00C46A] text-[#0D1117]'
                          : 'text-[#9DA7B3] hover:text-[#E6EDF3]'
                      }`}
                    >
                      Round {r}
                    </button>
                  ),
                )}
              </div>
            )}
          </div>
          {!projector && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#30363D] px-3 py-1 text-sm text-[#9DA7B3] hover:text-[#E6EDF3]"
            >
              Close (Esc)
            </button>
          )}
        </div>

        <Scoreboard
          rows={rows}
          totalDays={session.config.daysPerRound}
          projector={projector}
        />
      </div>
    </div>
  );
}
