import type { SessionState } from '../engine';
import { DayScreen } from '../screens/DayScreen';
import { DebriefScreen } from '../screens/DebriefScreen';
import { EndScreen } from '../screens/EndScreen';
import { HedgeScreen } from '../screens/HedgeScreen';
import { IntroScreen } from '../screens/IntroScreen';
import { RealMarketScreen } from '../screens/RealMarketScreen';
import { RoundSummaryScreen } from '../screens/RoundSummaryScreen';
import { SetupScreen } from '../screens/SetupScreen';

interface ScreenRouterProps {
  session: SessionState;
  projector?: boolean;
}

export function ScreenRouter({ session, projector = false }: ScreenRouterProps) {
  switch (session.screen) {
    case 'setup':
      return <SetupScreen session={session} projector={projector} />;
    case 'intro':
      return <IntroScreen session={session} projector={projector} />;
    case 'day':
      return <DayScreen session={session} projector={projector} />;
    case 'round-summary':
      return <RoundSummaryScreen session={session} projector={projector} />;
    case 'hedge':
      return <HedgeScreen session={session} projector={projector} />;
    case 'real-market':
      return <RealMarketScreen session={session} projector={projector} />;
    case 'debrief':
      return <DebriefScreen session={session} projector={projector} />;
    case 'end':
      return <EndScreen session={session} projector={projector} />;
  }
}
