import { formatFloat, type ScoreboardRow } from '../engine';
import { TrophyIcon } from './Icons';
import { MathFormula } from './MathFormula';
import { RegretChart } from './RegretChart';

interface ScoreboardProps {
  rows: ScoreboardRow[];
  totalDays: number;
  title?: string;
  projector?: boolean;
}

export function Scoreboard({ rows, totalDays, title, projector = false }: ScoreboardProps) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-[#30363D] bg-[#161B22] p-8 text-center text-[#9DA7B3]">
        No rounds recorded yet.
      </div>
    );
  }

  return (
    <div
      className="overflow-hidden rounded-xl border border-[#30363D] bg-[#161B22]"
      data-testid="scoreboard-table"
    >
      {title && (
        <div className="border-b border-[#30363D] px-5 py-3">
          <h3 className={`font-bold text-[#E6EDF3] ${projector ? 'text-2xl' : 'text-lg'}`}>
            {title}
          </h3>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-[#30363D] bg-[#0D1117]/70 text-xs uppercase tracking-wider text-[#9DA7B3]">
              <th className="px-4 py-3">Rank</th>
              <th className="px-4 py-3">Team</th>
              <th className="px-4 py-3 text-right">
                Loss <MathFormula latex="\hat{L}" />
              </th>
              <th className="px-4 py-3 text-right text-[#00C46A]">▲ Bull</th>
              <th className="px-4 py-3 text-right text-[#F85149]">▼ Bear</th>
              <th className="px-4 py-3 text-right text-[#D29922]">≈ Trend</th>
              <th className="px-4 py-3 text-right">
                Best <MathFormula latex="L^*" />
              </th>
              <th className="px-4 py-3 text-right">
                Regret <MathFormula latex="R" />
              </th>
              <th className="px-4 py-3 text-center">Trend</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#30363D]">
            {rows.map((row, idx) => {
              const fmt = (v: number) => (row.isAlgorithm ? formatFloat(v, 2) : formatFloat(v, 1));

              return (
                <tr
                  key={row.id}
                  data-testid={`scoreboard-row-${row.id}`}
                  className={
                    row.isAlgorithm
                      ? 'bg-[#1C222B]'
                      : row.isWinner
                        ? 'bg-[#0E3B2B]/40'
                        : 'hover:bg-[#1C222B]/50'
                  }
                >
                  <td className="px-4 py-3.5 font-mono text-sm text-[#9DA7B3]">
                    {row.isWinner ? (
                      <span className="inline-flex items-center gap-1 font-bold text-[#00C46A]">
                        <TrophyIcon className="h-4 w-4" />#{idx + 1}
                      </span>
                    ) : (
                      `#${idx + 1}`
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-bold text-[#E6EDF3] ${projector ? 'text-2xl' : 'text-base'}`}
                      >
                        {row.name}
                      </span>
                      {row.isWinner && (
                        <span className="rounded bg-[#00C46A]/20 px-2 py-0.5 font-mono text-xs font-semibold text-[#00C46A]">
                          WINNER
                        </span>
                      )}
                      {row.isAlgorithm && row.bound !== undefined && (
                        <span className="rounded bg-[#D29922]/20 px-2 py-0.5 font-mono text-xs font-semibold text-[#D29922]">
                          Bound ≤ {formatFloat(row.bound, 2)}
                        </span>
                      )}
                    </div>
                  </td>
                  <td
                    className={`px-4 py-3.5 text-right font-mono tabular-nums ${
                      projector ? 'text-2xl' : 'text-base'
                    }`}
                  >
                    {fmt(row.teamLoss)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#9DA7B3]">
                    {formatFloat(row.bullLoss, 1)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#9DA7B3]">
                    {formatFloat(row.bearLoss, 1)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#9DA7B3]">
                    {formatFloat(row.trendLoss, 1)}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-[#E6EDF3]">
                    {formatFloat(row.bestAnalystLoss, 1)}
                  </td>
                  <td
                    className={`px-4 py-3.5 text-right font-mono font-bold tabular-nums ${
                      projector ? 'text-3xl' : 'text-xl'
                    } ${row.isWinner ? 'text-[#00C46A]' : 'text-[#E6EDF3]'}`}
                  >
                    {fmt(row.regret)}
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex justify-center">
                      <RegretChart
                        series={row.regretSeries}
                        maxDays={totalDays}
                        bound={row.bound}
                        stroke={row.isAlgorithm ? '#D29922' : '#00C46A'}
                        width={110}
                        height={34}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
