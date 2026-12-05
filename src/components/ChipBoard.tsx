import { motion, useReducedMotion } from 'framer-motion';
import { useState, type DragEvent } from 'react';
import { ANALYST_META } from '../content/strings';
import {
  ANALYST_IDS,
  sumChips,
  TOTAL_CHIPS,
  validateChips,
  type AllocationMode,
  type AnalystId,
  type ChipAllocation,
} from '../engine';

interface ChipBoardProps {
  chips: ChipAllocation;
  mode: AllocationMode;
  selectedAnalyst: AnalystId;
  locked: boolean;
  marketResolved?: boolean;
  highlightedSlot?: number | null;
  drawnFinal?: boolean;
  drawnAnalyst?: AnalystId;
  readOnly?: boolean;
  projector?: boolean;
  onSelectAnalyst?: (id: AnalystId) => void;
  onAddChip?: (id: AnalystId) => void;
  onRemoveChip?: (id: AnalystId) => void;
  onAllIn?: (id: AnalystId) => void;
  onClear?: () => void;
  onLockIn?: () => void;
  onMoveChip?: (from: AnalystId | 'tray', to: AnalystId) => void;
}

export function ChipBoard({
  chips,
  mode,
  selectedAnalyst,
  locked,
  marketResolved = false,
  highlightedSlot = null,
  drawnFinal = false,
  drawnAnalyst,
  readOnly = false,
  projector = false,
  onSelectAnalyst,
  onAddChip,
  onRemoveChip,
  onAllIn,
  onClear,
  onLockIn,
  onMoveChip,
}: ChipBoardProps) {
  const reduceMotion = useReducedMotion();
  const [dragOverAnalyst, setDragOverAnalyst] = useState<AnalystId | null>(null);

  const placed = sumChips(chips);
  const remaining = Math.max(0, TOTAL_CHIPS - placed);
  const validation = validateChips(chips, mode);
  const interactive = !locked && !readOnly;

  const handleDragStart = (e: DragEvent, source: AnalystId | 'tray') => {
    if (!interactive) return;
    e.dataTransfer.setData('text/plain', source);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDrop = (e: DragEvent, target: AnalystId) => {
    e.preventDefault();
    setDragOverAnalyst(null);
    if (!interactive) return;
    const source = e.dataTransfer.getData('text/plain') as AnalystId | 'tray';
    if (
      onMoveChip &&
      (source === 'tray' || source === 'bull' || source === 'bear' || source === 'trend')
    ) {
      if (source !== target) {
        onMoveChip(source, target);
      }
    } else if (onAddChip) {
      onAddChip(target);
    }
  };

  return (
    <div
      className="flex h-full flex-col justify-between rounded-xl border border-[#30363D] bg-[#161B22] p-5"
      data-testid="chip-board"
    >
      <div>
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className={`font-bold text-[#E6EDF3] ${projector ? 'text-2xl' : 'text-lg'}`}>
              Chip Board
            </h2>
            <p className={`text-[#9DA7B3] ${projector ? 'text-lg' : 'text-xs'}`}>
              {mode === 'all-in'
                ? 'Round 1 rule: put all 10 chips on ONE analyst.'
                : 'Place 10 chips across the analysts (click, drag, or press 1/2/3).'}
            </p>
          </div>
          <div className="text-right">
            <span
              className={`font-mono font-bold tabular-nums ${
                projector ? 'text-3xl' : 'text-xl'
              } ${placed === TOTAL_CHIPS ? 'text-[#00C46A]' : 'text-[#E6EDF3]'}`}
            >
              {placed} / {TOTAL_CHIPS}
            </span>
            <div className="text-xs text-[#9DA7B3]">chips placed</div>
          </div>
        </div>

        {/* Unplaced chip tray */}
        <div className="mb-4 rounded-lg border border-[#30363D] bg-[#0D1117] px-3 py-2.5">
          <div className="mb-1.5 flex items-center justify-between text-xs text-[#9DA7B3]">
            <span>Unplaced tray ({remaining})</span>
            {interactive && placed > 0 && (
              <button
                type="button"
                onClick={onClear}
                className="text-xs text-[#9DA7B3] underline hover:text-[#E6EDF3]"
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex min-h-[28px] flex-wrap items-center gap-2">
            {remaining === 0 ? (
              <span className="font-mono text-xs text-[#00C46A]">All 10 chips allocated</span>
            ) : (
              Array.from({ length: remaining }).map((_, idx) => (
                <div
                  key={idx}
                  draggable={interactive}
                  onDragStart={(e) => handleDragStart(e, 'tray')}
                  className={`h-6 w-6 rounded-full border-2 border-[#E6EDF3]/60 bg-[#30363D] shadow-sm ${
                    interactive ? 'cursor-grab active:cursor-grabbing hover:border-[#00C46A]' : ''
                  }`}
                  title={interactive ? 'Drag onto an analyst' : undefined}
                />
              ))
            )}
          </div>
        </div>

        {/* Analyst drop zones */}
        <div className="space-y-3">
          {ANALYST_IDS.map((id) => {
            const meta = ANALYST_META[id];
            const count = chips[id];
            const pct = count * 10;
            const isSelected = selectedAnalyst === id;
            const isDragOver = dragOverAnalyst === id;
            const slotOffset =
              id === 'bull' ? 0 : id === 'bear' ? chips.bull : chips.bull + chips.bear;
            const isDrawnRow = drawnFinal && drawnAnalyst === id;

            return (
              <div
                key={id}
                onDragOver={(e) => {
                  if (!interactive) return;
                  e.preventDefault();
                  setDragOverAnalyst(id);
                }}
                onDragLeave={() => setDragOverAnalyst(null)}
                onDrop={(e) => handleDrop(e, id)}
                onClick={() => {
                  if (!interactive) return;
                  onSelectAnalyst?.(id);
                  onAddChip?.(id);
                }}
                data-testid={`chip-zone-${id}`}
                className={`rounded-xl border-2 p-3 transition-all ${
                  isDragOver
                    ? 'border-[#00C46A] bg-[#00C46A]/10'
                    : isDrawnRow
                      ? 'border-[#D29922] bg-[#47380B]/30'
                      : isSelected && interactive
                        ? 'border-[#E6EDF3]/80 bg-[#0D1117]'
                        : 'border-[#30363D] bg-[#0D1117]/80'
                } ${interactive ? 'cursor-pointer hover:border-[#9DA7B3]' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`font-mono text-lg font-bold ${meta.textClass}`}>
                      {meta.symbol}
                    </span>
                    <span className={`font-semibold ${projector ? 'text-2xl' : 'text-base'}`}>
                      {meta.name}
                    </span>
                    {isDrawnRow && (
                      <span className="rounded bg-[#D29922] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#0D1117]">
                        Drawn
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        projector ? 'text-3xl' : 'text-xl'
                      }`}
                    >
                      {count}
                    </span>
                    <span
                      className={`w-12 text-right font-mono text-[#9DA7B3] tabular-nums ${
                        projector ? 'text-xl' : 'text-sm'
                      }`}
                    >
                      {pct}%
                    </span>

                    {interactive && (
                      <div
                        className="ml-2 flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onRemoveChip?.(id)}
                          disabled={count === 0}
                          aria-label={`Remove chip from ${meta.name}`}
                          className="h-7 w-7 rounded border border-[#30363D] bg-[#161B22] font-mono text-sm font-bold text-[#E6EDF3] hover:bg-[#30363D] disabled:opacity-30"
                        >
                          −
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddChip?.(id)}
                          disabled={mode === 'free' && remaining === 0}
                          aria-label={`Add chip to ${meta.name}`}
                          className="h-7 w-7 rounded border border-[#30363D] bg-[#161B22] font-mono text-sm font-bold text-[#E6EDF3] hover:bg-[#30363D] disabled:opacity-30"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => onAllIn?.(id)}
                          aria-label={`Put all 10 chips on ${meta.name}`}
                          className="rounded border border-[#30363D] bg-[#161B22] px-2 py-1 font-mono text-xs font-semibold text-[#E6EDF3] hover:bg-[#30363D]"
                        >
                          All 10
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Visual chip stack */}
                <div className="mt-2.5 flex min-h-[26px] flex-wrap items-center gap-1.5">
                  {Array.from({ length: count }).map((_, chipIdx) => {
                    const globalSlot = slotOffset + chipIdx;
                    const isHighlighted = highlightedSlot === globalSlot;
                    const isDimmed = highlightedSlot !== null && !isHighlighted && drawnFinal;

                    return (
                      <motion.div
                        key={`${id}-${chipIdx}`}
                        initial={reduceMotion ? false : { scale: 0.6, opacity: 0 }}
                        animate={{
                          scale: isHighlighted ? (drawnFinal ? 1.3 : 1.2) : 1,
                          opacity: isDimmed ? 0.45 : 1,
                        }}
                        transition={{ duration: reduceMotion ? 0 : 0.12 }}
                        draggable={interactive}
                        onDragStart={(e) => handleDragStart(e as unknown as DragEvent, id)}
                        onClick={(e) => e.stopPropagation()}
                        data-testid={
                          isHighlighted && drawnFinal ? 'drawn-chip-highlight' : undefined
                        }
                        className={`flex h-6 w-6 items-center justify-center rounded-full border font-mono text-[10px] font-bold shadow ${meta.chipClass} ${
                          isHighlighted
                            ? 'border-[#E6EDF3] ring-2 ring-[#E6EDF3] ring-offset-2 ring-offset-[#0D1117]'
                            : 'border-black/40'
                        } ${interactive ? 'cursor-grab active:cursor-grabbing' : ''}`}
                      >
                        {globalSlot + 1}
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer status / Lock in button */}
      {(!readOnly || marketResolved) && (
        <div className="mt-5">
          {!locked && !readOnly ? (
            <button
              type="button"
              onClick={onLockIn}
              disabled={!validation.valid}
              data-testid="lock-in-button"
              className="w-full rounded-xl bg-[#00C46A] px-5 py-3.5 text-lg font-bold text-[#0D1117] transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-[#30363D] disabled:text-[#9DA7B3]"
            >
              {validation.valid
                ? 'Lock In 10 Chips (Enter)'
                : (validation.error ?? 'Place 10 chips to continue')}
            </button>
          ) : !marketResolved ? (
            <div className="rounded-xl border border-[#00C46A]/40 bg-[#00C46A]/10 px-4 py-3 text-center font-mono text-sm font-semibold text-[#00C46A]">
              ✓ Allocation locked — waiting for market
            </div>
          ) : highlightedSlot !== null && !drawnFinal ? (
            <div className="rounded-xl border border-[#D29922]/50 bg-[#47380B]/40 px-4 py-3 text-center font-mono text-sm font-semibold text-[#D29922]">
              Drawing 1 of 10 chips...
            </div>
          ) : drawnFinal && drawnAnalyst && highlightedSlot !== null ? (
            <div className="rounded-xl border border-[#D29922]/50 bg-[#47380B]/40 px-4 py-3 text-center font-mono text-sm font-semibold text-[#E6EDF3]">
              Drawn chip #{highlightedSlot + 1} / 10 →{' '}
              <span className={ANALYST_META[drawnAnalyst].textClass}>
                {ANALYST_META[drawnAnalyst].symbol} {ANALYST_META[drawnAnalyst].name}
              </span>
            </div>
          ) : (
            <div className="rounded-xl border border-[#30363D] bg-[#0D1117] px-4 py-3 text-center font-mono text-sm font-semibold text-[#9DA7B3]">
              ✓ Market resolved
            </div>
          )}
        </div>
      )}
    </div>
  );
}
