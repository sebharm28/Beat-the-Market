import { motion, useReducedMotion } from 'framer-motion';
import { ANALYST_META, APP_TEXT } from '../content/strings';
import { ANALYST_IDS, formatTenths, type TeamDayRecord } from '../engine';
import { CheckCircleIcon, XCircleIcon } from './Icons';
import { RegretChart } from './RegretChart';

interface ResultStripProps {
  record: TeamDayRecord;
  regretSeries: number[];
  totalDays: number;
  round: 1 | 2;
  drawing?: boolean;
  projector?: boolean;
  readOnly?: boolean;
  nextLabel: string;
  onNext?: () => void;
}

export function ResultStrip({
  record,
  regretSeries,
  totalDays,
  round,
  drawing = false,
  projector = false,
  readOnly = false,
  nextLabel,
  onNext,
}: ResultStripProps) {
  const reduceMotion = useReducedMotion();
  const drawnMeta = record.drawnAnalyst ? ANALYST_META[record.drawnAnalyst] : null;
  const drawnPred = record.drawnAnalyst ? record.predictions[record.drawnAnalyst] : null;
  const drawnChipNumber = record.drawnChipIndex !== undefined ? record.drawnChipIndex + 1 : null;

  return (
    <motion.div
      initial={reduceMotion ? false : { y: 12, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.25 }}
      data-testid="result-strip"
      className="rounded-xl border border-[#30363D] bg-[#161B22] p-4"
    >
      {/* Round 2 drawn chip callout */}
      {round === 2 && drawnMeta && (
        <motion.div
          initial={reduceMotion ? false : { scale: 0.96, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.25 }}
          data-testid="round2-drawn-chip"
          className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#D29922]/50 bg-[#47380B]/40 px-4 py-2.5"
        >
          <div className="flex flex-wrap items-center gap-3">
            {drawing ? (
              <>
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#D29922] bg-[#0D1117] font-mono text-sm font-bold text-[#D29922]">
                  ?
                </span>
                <span
                  className={`font-bold text-[#D29922] ${projector ? 'text-2xl' : 'text-base'}`}
                >
                  Drawing 1 chip at random from your 10 chips...
                </span>
              </>
            ) : (
              <>
                <span
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-full font-mono text-lg font-bold ${drawnMeta.chipClass}`}
                >
                  {drawnMeta.symbol}
                </span>
                <span
                  className={`font-bold text-[#E6EDF3] ${projector ? 'text-2xl' : 'text-base'}`}
                >
                  Today you followed: <span className={drawnMeta.textClass}>{drawnMeta.name}</span>
                  {drawnPred && (
                    <span
                      className={`ml-2 rounded px-2 py-0.5 font-mono text-xs font-bold ${
                        drawnPred === 'up'
                          ? 'bg-[#0E3B2B] text-[#00C46A]'
                          : 'bg-[#4A1A1E] text-[#F85149]'
                      }`}
                    >
                      {drawnPred === 'up' ? '▲ UP' : '▼ DOWN'}
                    </span>
                  )}
                  {drawnChipNumber !== null && (
                    <span className="ml-2 font-mono text-xs font-normal text-[#9DA7B3]">
                      (Chip #{drawnChipNumber} of 10)
                    </span>
                  )}
                </span>
              </>
            )}
          </div>
          <span className={`text-[#9DA7B3] ${projector ? 'text-lg' : 'text-xs'}`}>
            {APP_TEXT.round2DrawDisclaimer}
          </span>
        </motion.div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* Analyst right/wrong badges */}
        <div className="flex flex-wrap items-center gap-2">
          {ANALYST_IDS.map((id) => {
            const meta = ANALYST_META[id];
            const right = record.analystLossesTenths[id] === 0;
            return (
              <span
                key={id}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-sm font-semibold ${
                  right
                    ? 'border-[#00C46A]/50 bg-[#0E3B2B] text-[#00C46A]'
                    : 'border-[#F85149]/50 bg-[#4A1A1E] text-[#F85149]'
                }`}
              >
                {right ? (
                  <CheckCircleIcon className="h-4 w-4" />
                ) : (
                  <XCircleIcon className="h-4 w-4" />
                )}
                <span>
                  {meta.symbol} {meta.name}
                </span>
              </span>
            );
          })}
        </div>

        {/* Key metrics */}
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <div className="text-xs uppercase tracking-wider text-[#9DA7B3]">Today&apos;s Loss</div>
            <div
              className={`font-mono font-bold tabular-nums text-[#E6EDF3] ${
                projector ? 'text-4xl' : 'text-2xl'
              }`}
            >
              {formatTenths(record.teamLossTenths)}
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-[#9DA7B3]">Running Loss</div>
            <div
              className={`font-mono font-bold tabular-nums text-[#E6EDF3] ${
                projector ? 'text-4xl' : 'text-2xl'
              }`}
            >
              {formatTenths(record.cumTeamLossTenths)}
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-[#9DA7B3]">Best Analyst</div>
            <div
              className={`font-mono font-bold tabular-nums text-[#9DA7B3] ${
                projector ? 'text-4xl' : 'text-2xl'
              }`}
            >
              {formatTenths(record.bestAnalystLossTenths)}
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-[#9DA7B3]">Running Regret</div>
            <div
              data-testid="running-regret"
              className={`font-mono font-bold tabular-nums ${
                projector ? 'text-5xl' : 'text-3xl'
              } ${record.regretTenths <= 0 ? 'text-[#00C46A]' : 'text-[#D29922]'}`}
            >
              {formatTenths(record.regretTenths)}
            </div>
          </div>

          <div className="hidden sm:block">
            <RegretChart
              series={regretSeries}
              maxDays={totalDays}
              width={120}
              height={40}
              stroke="#D29922"
            />
          </div>
        </div>

        {!readOnly && onNext && (
          <button
            type="button"
            onClick={onNext}
            data-testid="next-turn-button"
            className="rounded-xl bg-[#00C46A] px-6 py-3 text-base font-bold text-[#0D1117] transition hover:brightness-110"
          >
            {nextLabel}
          </button>
        )}
      </div>
    </motion.div>
  );
}
