import { useEffect } from 'react';
import { ScoreboardOverlay } from '../components/ModeratorChrome';
import { ScreenRouter } from '../components/ScreenRouter';
import { APP_TEXT } from '../content/strings';
import { useGameStore } from '../store/useGameStore';

export function ProjectorRoute() {
  const session = useGameStore((s) => s.session);
  const syncedUi = useGameStore((s) => s.syncedUi);
  const initSync = useGameStore((s) => s.initSync);

  useEffect(() => initSync('projector'), [initSync]);

  return (
    <div
      className="projector-mode flex min-h-screen flex-col bg-[#0D1117] text-[#E6EDF3] terminal-grid"
      data-testid="projector-route"
    >
      <main className="flex-1 px-6 py-5">
        <ScreenRouter session={session} projector />
      </main>
      <footer
        data-testid="financial-disclaimer"
        className="border-t border-[#30363D]/60 bg-[#0D1117]/90 px-6 py-2.5 text-center font-mono text-sm text-[#9DA7B3]"
      >
        {APP_TEXT.financialAdviceDisclaimer}
      </footer>
      <ScoreboardOverlay
        session={session}
        open={syncedUi.scoreboardOverlayOpen}
        projector
        onClose={() => undefined}
      />
    </div>
  );
}
