import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";

/** A synthetic infrared-style spectrum for illustration. Not taken from any sample file. */
const W = 320;
const H = 180;
const N = 160;
const X0 = 4000;
const X1 = 600;
const PEAKS = [
  { x: 3350, h: 0.55, w: 160 },
  { x: 2925, h: 0.62, w: 40 },
  { x: 2855, h: 0.4, w: 30 },
  { x: 1715, h: 0.9, w: 35 },
  { x: 1460, h: 0.42, w: 30 },
  { x: 1375, h: 0.3, w: 22 },
  { x: 1240, h: 0.5, w: 45 },
  { x: 1050, h: 0.66, w: 50 },
  { x: 720, h: 0.28, w: 25 },
];

const points = Array.from({ length: N }, (_, i) => {
  const wn = X0 + ((X1 - X0) * i) / (N - 1);
  const y = PEAKS.reduce((acc, p) => acc + p.h * Math.exp(-((wn - p.x) ** 2) / (2 * p.w ** 2)), 0.04);
  return { wn, y: Math.min(y, 1) };
});

const px = (i: number) => (i / (N - 1)) * W;
const py = (y: number) => H - 12 - y * (H - 28);

export function Spectrum() {
  const [index, setIndex] = useState<number | null>(null);
  const titleId = useId();
  const path = useMemo(() => points.map((p, i) => `${i ? "L" : "M"}${px(i).toFixed(1)} ${py(p.y).toFixed(1)}`).join(" "), []);

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (N - 1));
    setIndex(Math.max(0, Math.min(N - 1, i)));
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    setIndex((i) => Math.max(0, Math.min(N - 1, (i ?? N / 2) + (e.key === "ArrowRight" ? step : -step))));
  };

  const p = index === null ? null : points[index];

  return (
    <div className="spectrum">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-labelledby={titleId}
        tabIndex={0}
        onPointerMove={onMove}
        onPointerLeave={() => setIndex(null)}
        onKeyDown={onKey}
        onBlur={() => setIndex(null)}
      >
        <title id={titleId}>Illustrative spectrum. Use the left and right arrow keys to read values.</title>
        {[0.25, 0.5, 0.75].map((g) => (
          <line key={g} x1={0} x2={W} y1={py(g)} y2={py(g)} className="spectrum__grid" />
        ))}
        <path d={path} className="spectrum__line" />
        {p && index !== null && (
          <g>
            <line x1={px(index)} x2={px(index)} y1={0} y2={H} className="spectrum__cross" />
            <circle cx={px(index)} cy={py(p.y)} r={4} className="spectrum__dot" />
          </g>
        )}
      </svg>
      <p className="spectrum__readout mono tnum" aria-live="polite">
        {p ? (
          <>
            {Math.round(p.wn).toLocaleString("en-US")} cm⁻¹ · {p.y.toFixed(3)}
          </>
        ) : (
          "Point at the line to read it"
        )}
      </p>
    </div>
  );
}
