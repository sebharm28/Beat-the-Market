import { motion, useReducedMotion } from 'framer-motion';
import { AnalystCard } from '../components/AnalystCard';
import { MathFormula, MathText } from '../components/MathFormula';
import { APP_TEXT } from '../content/strings';
import { ANALYST_IDS, getAllPredictions, type SessionState } from '../engine';
import { useGameStore } from '../store/useGameStore';

interface IntroScreenProps {
  session: SessionState;
  projector?: boolean;
}

export function IntroScreen({ session, projector = false }: IntroScreenProps) {
  const dispatch = useGameStore((s) => s.dispatch);
  const reduceMotion = useReducedMotion();
  const predictions = getAllPredictions(null);

  if (session.introSlide === 0) {
    return (
      <div
        className="flex min-h-[78vh] flex-col items-center justify-center text-center"
        data-testid="intro-title-screen"
      >
        <motion.div
          initial={reduceMotion ? false : { y: 14, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.35 }}
          className="max-w-4xl space-y-6"
        >
          <div className="inline-flex items-center gap-3 rounded-full border border-[#00C46A]/40 bg-[#0E3B2B] px-5 py-1.5 font-mono text-sm font-semibold uppercase tracking-widest text-[#00C46A]">
            <span>▲ Bull</span>
            <span>·</span>
            <span>▼ Bear</span>
            <span>·</span>
            <span>≈ Trend</span>
          </div>

          <h1
            className={`font-bold tracking-tight text-[#E6EDF3] ${
              projector ? 'text-8xl' : 'text-6xl'
            }`}
          >
            {APP_TEXT.title}
          </h1>

          <p className={`text-[#9DA7B3] ${projector ? 'text-4xl' : 'text-2xl'}`}>
            {APP_TEXT.subtitle}
          </p>

          <div className="pt-4 font-mono text-base text-[#9DA7B3]">
            {session.config.teams.length} team{session.config.teams.length > 1 ? 's' : ''} ·{' '}
            {session.config.daysPerRound} days per round · Seed{' '}
            <span className="text-[#E6EDF3]">{session.config.seed}</span>
          </div>

          {!projector && (
            <div className="pt-6">
              <button
                type="button"
                onClick={() => dispatch({ type: 'NEXT_STEP' })}
                data-testid="intro-next-button"
                className="rounded-xl bg-[#00C46A] px-8 py-4 text-xl font-bold text-[#0D1117] transition hover:brightness-110"
              >
                How It Works →
              </button>
            </div>
          )}
        </motion.div>
      </div>
    );
  }

  return (
    <div
      className="mx-auto flex max-w-6xl flex-col justify-center space-y-8 py-4"
      data-testid="intro-setup-screen"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-sm uppercase tracking-widest text-[#00C46A]">
            Rules &amp; Experts
          </div>
          <h1 className={`font-bold text-[#E6EDF3] ${projector ? 'text-5xl' : 'text-4xl'}`}>
            {APP_TEXT.setupHeading}
          </h1>
        </div>
        <div className="rounded-lg border border-[#30363D] bg-[#161B22] px-4 py-2 text-sm text-[#9DA7B3]">
          Goal: minimize regret{' '}
          <span className="font-bold text-[#E6EDF3]">
            <MathFormula latex="R_T = \hat{L}_T - L_T^*" />
          </span>
        </div>
      </div>

      {/* Three analyst cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {ANALYST_IDS.map((id) => (
          <AnalystCard key={id} analystId={id} prediction={predictions[id]} projector={projector} />
        ))}
      </div>

      {/* Three steps of a trading day */}
      <div className="rounded-2xl border border-[#30363D] bg-[#161B22] p-6">
        <h2 className={`mb-4 font-bold text-[#E6EDF3] ${projector ? 'text-3xl' : 'text-xl'}`}>
          Every Trading Day (3 Steps)
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {APP_TEXT.daySteps.map((step) => (
            <div key={step.num} className="rounded-xl border border-[#30363D] bg-[#0D1117] p-4">
              <div className="mb-2 flex items-center gap-3">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#00C46A] font-mono text-sm font-bold text-[#0D1117]">
                  {step.num}
                </span>
                <h3 className={`font-bold text-[#E6EDF3] ${projector ? 'text-2xl' : 'text-lg'}`}>
                  {step.title}
                </h3>
              </div>
              <p className={`text-[#9DA7B3] ${projector ? 'text-xl' : 'text-sm'}`}>
                <MathText text={step.detail} />
              </p>
            </div>
          ))}
        </div>
      </div>

      {!projector && (
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={() => dispatch({ type: 'PREV_STEP' })}
            className="rounded-xl border border-[#30363D] bg-[#161B22] px-5 py-3 text-base font-semibold text-[#9DA7B3] hover:text-[#E6EDF3]"
          >
            ← Back
          </button>
          <button
            type="button"
            onClick={() => dispatch({ type: 'NEXT_STEP' })}
            data-testid="start-round1-button"
            className="rounded-xl bg-[#00C46A] px-8 py-3.5 text-xl font-bold text-[#0D1117] transition hover:brightness-110"
          >
            Start Round 1: All In →
          </button>
        </div>
      )}
    </div>
  );
}
