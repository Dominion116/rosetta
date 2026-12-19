import type { MockChart } from "../mock";

const W = 640;
const H = 260;
const M = { top: 18, right: 18, bottom: 42, left: 54 };

function ticks(min: number, max: number, count: number): number[] {
  if (max === min) return [min];
  return Array.from({ length: count }, (_, i) => min + ((max - min) * i) / (count - 1));
}

function fmt(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 10000) return `${Math.round(n / 1000)}k`;
  if (abs >= 100) return n.toFixed(0);
  if (abs >= 1) return n.toFixed(1);
  return n.toFixed(2);
}

export function Chart({ chart }: { chart: MockChart }) {
  const points = chart.points;
  if (points.length < 2) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const rawYMin = Math.min(...ys);
  const rawYMax = Math.max(...ys);
  const yPad = (rawYMax - rawYMin || Math.abs(rawYMax) || 1) * 0.1;
  const yMin = rawYMin - yPad;
  const yMax = rawYMax + yPad;

  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const sx = (x: number) => M.left + ((x - xMin) / (xMax - xMin || 1)) * plotW;
  const sy = (y: number) => M.top + plotH - ((y - yMin) / (yMax - yMin || 1)) * plotH;

  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.x).toFixed(2)} ${sy(p.y).toFixed(2)}`).join(" ");
  const area = `${line} L${sx(xMax).toFixed(2)} ${(M.top + plotH).toFixed(2)} L${sx(xMin).toFixed(2)} ${(M.top + plotH).toFixed(2)} Z`;
  const yTicks = ticks(yMin, yMax, 4);
  const xTicks = ticks(xMin, xMax, 4);
  const peak = points.reduce((best, p) => (p.y > best.y ? p : best), points[0] as { x: number; y: number });
  const summary = `${chart.title}: ${points.length} points, ${chart.yLabel} from ${fmt(rawYMin)} to ${fmt(rawYMax)}, peak ${fmt(peak.y)} at ${fmt(peak.x)}.`;

  return (
    <figure className="chart">
      <figcaption className="chart__head">
        <span className="mono chart__title">{chart.title}</span>
        <span className="muted chart__note">{chart.note}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary}>
        <path d={area} fill="var(--color-surface)" />
        {yTicks.map((t) => (
          <g key={`y-${t}`}>
            <line className="chart__grid" x1={M.left} x2={W - M.right} y1={sy(t)} y2={sy(t)} />
            <text className="chart__label" x={M.left - 8} y={sy(t) + 3} textAnchor="end">
              {fmt(t)}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <g key={`x-${t}`}>
            <line className="chart__grid" x1={sx(t)} x2={sx(t)} y1={M.top} y2={M.top + plotH} />
            <text className="chart__label" x={sx(t)} y={H - M.bottom + 16} textAnchor="middle">
              {fmt(t)}
            </text>
          </g>
        ))}
        <line className="chart__axis" x1={M.left} x2={M.left} y1={M.top} y2={M.top + plotH} />
        <line className="chart__axis" x1={M.left} x2={W - M.right} y1={M.top + plotH} y2={M.top + plotH} />
        <path className="chart__line" d={line} />
        <circle className="chart__peak" cx={sx(peak.x)} cy={sy(peak.y)} r={4} />
        <text className="chart__label" x={M.left + plotW / 2} y={H - 6} textAnchor="middle">
          {chart.xLabel}
        </text>
        <text
          className="chart__label"
          x={14}
          y={M.top + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 14 ${M.top + plotH / 2})`}
        >
          {chart.yLabel}
        </text>
      </svg>
    </figure>
  );
}
