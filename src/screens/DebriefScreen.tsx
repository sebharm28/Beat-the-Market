import { motion, useReducedMotion } from 'framer-motion';
import { useMemo } from 'react';
import { MathFormula, MathText } from '../components/MathFormula';
import { buildDebriefQuestions } from '../content/strings';
import type { SessionState } from '../engine';
import { useGameStore } from '../store/useGameStore';

interface DebriefScreenProps {
  session: SessionState;
  projector?: boolean;
}

export function DebriefScreen({ session, projector = false }: DebriefScreenProps) {
  const dispatch = useGameStore((s) => s.dispatch);
  const reduceMotion = useReducedMotion();

  const questions = useMemo(() => buildDebriefQuestions(session), [session]);
  const activeIdx = Math.min(session.debriefIndex, questions.length - 1);
  const current = questions[activeIdx]!;
  const isRevealed = Boolean(session.debriefRevealed[activeIdx]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-4" data-testid="debrief-screen">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="font-mono text-sm uppercase tracking-widest text-[#00C46A]">
            Debrief · Question {current.number} of {questions.length}
          </div>
          <h1 className={`font-bold text-[#E6EDF3] ${projector ? 'text-5xl' : 'text-3xl'}`}>
            Connecting the Game to Theory
          </h1>
        </div>

        {/* Question stepper pills */}
        <div className="flex items-center gap-2">
          {questions.map((q, idx) => (
            <button
              key={q.id}
              type="button"
              disabled={projector}
              onClick={() => dispatch({ type: 'GO_TO_DEBRIEF', index: idx })}
              className={`rounded-lg border px-3 py-1.5 font-mono text-sm font-bold transition ${
                idx === activeIdx
                  ? 'border-[#00C46A] bg-[#0E3B2B] text-[#00C46A]'
                  : session.debriefRevealed[idx]
                    ? 'border-[#30363D] bg-[#161B22] text-[#E6EDF3]'
                    : 'border-[#30363D] bg-[#0D1117] text-[#9DA7B3]'
              }`}
            >
              Q{q.number}
            </button>
          ))}
        </div>
      </div>

      {/* Question Card */}
      <div
        className="rounded-2xl border-2 border-[#30363D] bg-[#161B22] p-8 shadow-xl"
        data-testid={`debrief-card-q${current.number}`}
      >
        <div className="mb-3 font-mono text-sm font-semibold uppercase tracking-wider text-[#D29922]">
          Question {current.number}
        </div>
        <h2
          className={`font-bold leading-snug text-[#E6EDF3] ${projector ? 'text-5xl' : 'text-3xl'}`}
        >
          {current.question}
        </h2>

        {!isRevealed ? (
          <div className="mt-8">
            {!projector ? (
              <button
                type="button"
                onClick={() => dispatch({ type: 'REVEAL_DEBRIEF', index: activeIdx })}
                data-testid="debrief-reveal-button"
                className="rounded-xl bg-[#00C46A] px-7 py-3.5 text-lg font-bold text-[#0D1117] transition hover:brightness-110"
              >
                Reveal Answer (Space)
              </button>
            ) : (
              <div className="rounded-xl border border-dashed border-[#30363D] bg-[#0D1117]/60 p-6 text-center text-2xl text-[#9DA7B3]">
                Discuss with the room...
              </div>
            )}
          </div>
        ) : (
          <motion.div
            initial={reduceMotion ? false : { y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.25 }}
            className="mt-6 space-y-5 border-t border-[#30363D] pt-6"
            data-testid="debrief-answer"
          >
            <p className={`font-semibold text-[#E6EDF3] ${projector ? 'text-3xl' : 'text-xl'}`}>
              {current.summary}
            </p>

            {/* Formula block */}
            <div className="overflow-x-auto rounded-xl border border-[#30363D] bg-[#0D1117] px-5 py-4 text-center text-[#E6EDF3]">
              <MathFormula latex={current.formulaLatex} displayMode />
            </div>

            {/* Live session quote */}
            {current.liveQuote && (
              <div
                data-testid="debrief-live-quote"
                className="rounded-xl border border-[#00C46A]/50 bg-[#0E3B2B]/50 px-5 py-3.5 text-[#E6EDF3]"
              >
                <div className="mb-1 font-mono text-xs uppercase tracking-wider text-[#00C46A]">
                  From Today&apos;s Session
                </div>
                <div className={projector ? 'text-2xl' : 'text-base'}>
                  <MathText text={current.liveQuote} />
                </div>
              </div>
            )}

            <ul className={`space-y-2 text-[#9DA7B3] ${projector ? 'text-2xl' : 'text-base'}`}>
              {current.detailPoints.map((pt, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="text-[#00C46A]">▸</span>
                  <span>
                    <MathText text={pt} />
                  </span>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </div>

      {/* Footer navigation */}
      {!projector && (
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={() => dispatch({ type: 'PREV_STEP' })}
            className="rounded-xl border border-[#30363D] bg-[#161B22] px-5 py-3 text-base font-semibold text-[#9DA7B3] hover:text-[#E6EDF3]"
          >
            ← Previous
          </button>
          <button
            type="button"
            onClick={() => dispatch({ type: 'NEXT_STEP' })}
            data-testid="debrief-next-button"
            className="rounded-xl bg-[#00C46A] px-7 py-3 text-lg font-bold text-[#0D1117] transition hover:brightness-110"
          >
            {!isRevealed
              ? 'Reveal Answer →'
              : activeIdx < questions.length - 1
                ? `Next Question (Q${activeIdx + 2}) →`
                : 'Final Standings →'}
          </button>
        </div>
      )}
    </div>
  );
}
