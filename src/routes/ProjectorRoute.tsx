import { useEffect } from 'react';
import { ScoreboardOverlay } from '../components/ModeratorChrome';
import { ScreenRouter } from '../components/ScreenRouter';
import { useGameStore } from '../store/useGameStore';

export function ProjectorRoute() {
  const session = useGameStore((s) => s.session);
  const syncedUi = useGameStore((s) => s.syncedUi);
  const initSync = useGameStore((s) => s.initSync);

  useEffect(() => initSync('projector'), [initSync]);

  return (
    <div
      className="projector-mode min-h-screen bg-[#0D1117] px-6 py-5 text-[#E6EDF3] terminal-grid"
      data-testid="projector-route"
    >
      <ScreenRouter session={session} projector />
      <ScoreboardOverlay
        session={session}
        open={syncedUi.scoreboardOverlayOpen}
        projector
        onClose={() => undefined}
      />
    </div>
  );
}
