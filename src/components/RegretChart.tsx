interface RegretChartProps {
  series: number[];
  width?: number;
  height?: number;
  stroke?: string;
  bound?: number;
  maxDays?: number;
}

export function RegretChart({
  series,
  width = 140,
  height = 42,
  stroke = '#00C46A',
  bound,
  maxDays,
}: RegretChartProps) {
  const padX = 6;
  const padY = 6;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const allValues = [0, ...series, ...(bound !== undefined ? [bound] : [])];
  const minVal = Math.min(...allValues);
  const maxVal = Math.max(...allValues, 1);
  const span = Math.max(maxVal - minVal, 0.5);

  const count = Math.max(maxDays ?? series.length, series.length, 1);
  const xFor = (idx: number) =>
    count <= 1 ? padX + innerW / 2 : padX + (idx / (count - 1)) * innerW;
  const yFor = (val: number) => padY + innerH - ((val - minVal) / span) * innerH;

  const zeroY = yFor(0);
  const points = series.map((v, idx) => `${xFor(idx).toFixed(1)},${yFor(v).toFixed(1)}`).join(' ');

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible"
      aria-label="Regret over days chart"
    >
      {/* Zero baseline */}
      <line
        x1={padX}
        y1={zeroY}
        x2={width - padX}
        y2={zeroY}
        stroke="#30363D"
        strokeDasharray="3 3"
        strokeWidth={1}
      />

      {/* Optional theoretical bound line */}
      {bound !== undefined && (
        <line
          x1={padX}
          y1={yFor(bound)}
          x2={width - padX}
          y2={yFor(bound)}
          stroke="#D29922"
          strokeDasharray="4 2"
          strokeWidth={1.2}
        />
      )}

      {/* Regret polyline */}
      {series.length >= 2 && (
        <polyline
          fill="none"
          stroke={stroke}
          strokeWidth={2.2}
          strokeLinejoin="round"
          strokeLinecap="round"
          points={points}
        />
      )}

      {/* Data points */}
      {series.map((v, idx) => (
        <circle
          key={idx}
          cx={xFor(idx)}
          cy={yFor(v)}
          r={series.length === 1 ? 3.5 : 2.6}
          fill={stroke}
        />
      ))}
    </svg>
  );
}
