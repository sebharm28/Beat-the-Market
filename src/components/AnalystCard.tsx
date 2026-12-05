import { motion, useReducedMotion } from 'framer-motion';
import { ANALYST_META } from '../content/strings';
import { formatFloat, formatTenths, type AnalystId, type MarketMove } from '../engine';
import { CheckCircleIcon, XCircleIcon } from './Icons';

interface AnalystCardProps {
  analystId: AnalystId;
  prediction: MarketMove;
  runningLossTenths?: number;
  runningLossFloat?: number;
  outcome?: 'right' | 'wrong' | null;
  selected?: boolean;
  onSelect?: () => void;
  projector?: boolean;
  subtitle?: string;
}

export function AnalystCard({
  analystId,
  prediction,
  runningLossTenths,
  runningLossFloat,
  outcome = null,
  selected = false,
  onSelect,
  projector = false,
  subtitle,
}: AnalystCardProps) {
  const meta = ANALYST_META[analystId];
  const reduceMotion = useReducedMotion();

  const lossText =
    runningLossFloat !== undefined
      ? formatFloat(runningLossFloat, 1)
      : runningLossTenths !== undefined
        ? formatTenths(runningLossTenths)
        : null;

  const isWrong = outcome === 'wrong';
  const isRight = outcome === 'right';

  return (
    <motion.div
      animate={
        isWrong && !reduceMotion
          ? { x: [0, -6, 6, -4, 4, 0] }
          : { x: 0 }
      }
      transition={{ duration: 0.35 }}
      onClick={onSelect}
      role={onSelect ? 'button' : undefined}
      tabIndex={onSelect ? 0 : undefined}
      onKeyDown={
        onSelect
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect();
              }
            }
          : undefined
      }
      className={`rounded-xl border-2 p-4 transition-colors ${meta.bgClass} ${
        selected
          ? 'ring-2 ring-[#E6EDF3] border-[#E6EDF3]'
          : isWrong
            ? 'border-[#F85149]'
            : isRight
              ? 'border-[#00C46A]'
              : meta.borderClass
      } ${onSelect ? 'cursor-pointer hover:brightness-110' : ''}`}
      data-testid={`analyst-card-${analystId}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-black/30 font-mono text-2xl font-bold ${meta.textClass}`}
            aria-hidden="true"
          >
            {meta.symbol}
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h3 className={`font-bold tracking-tight ${projector ? 'text-2xl' : 'text-xl'}`}>
                {meta.name}
              </h3>
              {!projector && (
                <span className="rounded bg-black/35 px-1.5 py-0.5 font-mono text-xs text-[#9DA7B3]">
                  Key {meta.keyHint}
                </span>
              )}
            </div>
            <p className={`text-[#9DA7B3] ${projector ? 'text-lg' : 'text-sm'}`}>
              {subtitle ?? meta.shortRule}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1">
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono font-semibold ${
              projector ? 'text-xl' : 'text-sm'
            } ${
              prediction === 'up'
                ? 'border-[#00C46A]/50 bg-[#00C46A]/15 text-[#00C46A]'
                : 'border-[#F85149]/50 bg-[#F85149]/15 text-[#F85149]'
            }`}
          >
            <span>{prediction === 'up' ? '▲' : '▼'}</span>
            <span>{prediction.toUpperCase()}</span>
          </span>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5">
        {lossText !== null ? (
          <div className="flex items-baseline gap-2">
            <span className={`text-[#9DA7B3] ${projector ? 'text-lg' : 'text-xs uppercase tracking-wider'}`}>
              Loss
            </span>
            <span
              className={`font-mono font-semibold tabular-nums text-[#E6EDF3] ${
                projector ? 'text-2xl' : 'text-lg'
              }`}
            >
              {lossText}
            </span>
          </div>
        ) : (
          <span />
        )}

        {outcome && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono font-semibold ${
              projector ? 'text-lg' : 'text-xs'
            } ${
              isRight
                ? 'bg-[#00C46A]/20 text-[#00C46A]'
                : 'bg-[#F85149]/20 text-[#F85149]'
            }`}
          >
            {isRight ? (
              <>
                <CheckCircleIcon className="h-4 w-4" />
                RIGHT (+0)
              </>
            ) : (
              <>
                <XCircleIcon className="h-4 w-4" />
                WRONG (+1)
              </>
            )}
          </span>
        )}
      </div>
    </motion.div>
  );
}
