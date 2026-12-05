import { MotionConfig } from 'framer-motion';
import { ConsoleRoute } from './routes/ConsoleRoute';
import { ProjectorRoute } from './routes/ProjectorRoute';

export function App() {
  const path = typeof window !== 'undefined' ? window.location.pathname : '/';
  const isProjector = path === '/screen' || path.startsWith('/screen/');

  return (
    <MotionConfig reducedMotion="user">
      {isProjector ? <ProjectorRoute /> : <ConsoleRoute />}
    </MotionConfig>
  );
}

export default App;
