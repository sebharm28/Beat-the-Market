import { motion, useReducedMotion } from 'framer-motion';
import type { AiStrategy, MarketMode, MarketMove } from '../engine';
import { MathFormula } from './MathFormula';

interface MarketPanelProps {
  marketMode: MarketMode;
  aiStrategy: AiStrategy;
  readyForMove: boolean;
  aiThinking: boolean;
  revealedMove?: MarketMove | null;
  revealedReason?: string;
  readOnly?: boolean;
  projector?: boolean;
  onMove?: (move: MarketMove) => void;
}

const STRATEGY_LABEL: Record<AiStrategy, string> = {
  greedy: 'Greedy AI',
  regret: 'Regret-Lookahead AI',
  minimax: 'Minimax AI',
};

export function MarketPanel({
  marketMode,
  aiStrategy,
  readyForMove,
  aiThinking,
  revealedMove = null,
  revealedReason,
  readOnly = false,
  projector = false,
  onMove,
}: MarketPanelProps) {
  const reduceMotion = useReducedMotion();

  return (
    <div
      className="flex h-full flex-col justify-between rounded-xl border border-[#30363D] bg-[#161B22] p-5"
      data-testid="market-panel"
    >
      <div>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className={`font-bold text-[#E6EDF3] ${projector ? 'text-2xl' : 'text-lg'}`}>
              The Market
            </h2>
            <p className={`text-[#9DA7B3] ${projector ? 'text-lg' : 'text-xs'}`}>
              {marketMode === 'human'
                ? 'Audience adversary (maximizes team regret)'
                : `${STRATEGY_LABEL[aiStrategy]} (adaptive adversary)`}
            </p>
          </div>
          <span className="rounded-md border border-[#30363D] bg-[#0D1117] px-2.5 py-1 font-mono text-xs uppercase text-[#9DA7B3]">
            {marketMode === 'human' ? 'Human' : aiStrategy}
          </span>
        </div>

        {/* State 1: Waiting for team to lock in */}
        {!readyForMove && !revealedMove && (
          <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-[#30363D] bg-[#0D1117]/60 p-6 text-center">
            <div className="mb-2 font-mono text-3xl text-[#9DA7B3]">▲ / ▼</div>
            <p className={`text-[#9DA7B3] ${projector ? 'text-xl' : 'text-sm'}`}>
              Waiting for the team to lock in 10 chips...
            </p>
          </div>
        )}

        {/* State 2: Ready for Human market input */}
        {readyForMove && !revealedMove && marketMode === 'human' && (
          <div className="space-y-4">
            <p className={`text-[#E6EDF3] ${projector ? 'text-xl' : 'text-sm'}`}>
              The market sees the chips. Which direction does it move?
            </p>
            {!readOnly ? (
              <div className="grid grid-cols-1 gap-3">
                <button
                  type="button"
                  onClick={() => onMove?.('up')}
                  data-testid="market-up-button"
                  className="flex items-center justify-between rounded-xl border-2 border-[#00C46A] bg-[#0E3B2B] px-6 py-5 text-left transition hover:brightness-125"
                >
                  <span className="flex items-center gap-3">
                    <span className="font-mono text-3xl font-bold text-[#00C46A]">▲</span>
                    <span className="text-2xl font-bold text-[#E6EDF3]">UP</span>
                  </span>
                  <span className="rounded bg-black/40 px-2.5 py-1 font-mono text-sm text-[#9DA7B3]">
                    Key U
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onMove?.('down')}
                  data-testid="market-down-button"
                  className="flex items-center justify-between rounded-xl border-2 border-[#F85149] bg-[#4A1A1E] px-6 py-5 text-left transition hover:brightness-125"
                >
                  <span className="flex items-center gap-3">
                    <span className="font-mono text-3xl font-bold text-[#F85149]">▼</span>
                    <span className="text-2xl font-bold text-[#E6EDF3]">DOWN</span>
                  </span>
                  <span className="rounded bg-black/40 px-2.5 py-1 font-mono text-sm text-[#9DA7B3]">
                    Key D
                  </span>
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-[#D29922]/50 bg-[#47380B]/40 p-6 text-center">
                <p className="text-2xl font-bold text-[#D29922]">
                  Audience decides: ▲ UP or ▼ DOWN?
                </p>
              </div>
            )}
          </div>
        )}

        {/* State 3: Ready for AI market (thinking) */}
        {readyForMove && !revealedMove && marketMode === 'ai' && (
          <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-[#D29922]/40 bg-[#0D1117] p-6 text-center">
            <motion.div
              animate={reduceMotion ? undefined : { opacity: [0.4, 1, 0.4] }}
              transition={{ duration: 0.9, repeat: Infinity }}
              className="mb-3 font-mono text-3xl font-bold text-[#D29922]"
            >
              {aiThinking ? 'ANALYZING...' : 'READY'}
            </motion.div>
            <p className={`text-[#9DA7B3] ${projector ? 'text-xl' : 'text-sm'}`}>
              {STRATEGY_LABEL[aiStrategy]} is inspecting your chip split...
            </p>
          </div>
        )}

        {/* State 4: Market move revealed */}
        {revealedMove && (
          <motion.div
            initial={reduceMotion ? false : { scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.25 }}
            data-testid="market-revealed-move"
            className={`rounded-xl border-2 p-6 text-center ${
              revealedMove === 'up'
                ? 'border-[#00C46A] bg-[#0E3B2B]'
                : 'border-[#F85149] bg-[#4A1A1E]'
            }`}
          >
            <div className="text-xs uppercase tracking-widest text-[#9DA7B3]">Market Moved</div>
            <div
              className={`mt-2 font-mono text-5xl font-bold ${
                revealedMove === 'up' ? 'text-[#00C46A]' : 'text-[#F85149]'
              }`}
            >
              {revealedMove === 'up' ? '▲ UP' : '▼ DOWN'}
            </div>
            {revealedReason && (
              <p
                className={`mt-4 rounded-lg bg-black/30 px-3 py-2 text-[#E6EDF3] ${
                  projector ? 'text-xl' : 'text-sm'
                }`}
              >
                {revealedReason}
              </p>
            )}
          </motion.div>
        )}
      </div>

      <div className="mt-4 border-t border-[#30363D] pt-3 text-xs text-[#9DA7B3]">
        Adaptive adversary (Def. 4.2): sees distribution <MathFormula latex="p_t" /> before moving.
      </div>
    </div>
  );
}
