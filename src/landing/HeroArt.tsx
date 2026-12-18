import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { evidenceByKey, type EvidenceKey } from "../data/site";
import { hex2 } from "../data/sampleFile";
import { useReducedMotion } from "../hooks/motion";

const COLS = 56;
const ROWS = 22;
const CELL_W = 26;
const CELL_H = 22;

type Chunk = { col: number; len: number; bytes: number[]; evidence: EvidenceKey; type: string; offset: number };

const TYPES: Record<EvidenceKey, string[]> = {
  proven: ["u16 · countOf", "u32 · lengthOf", "crc32", "u32 · offsetOf"],
  anchored: ["s16 × 0.01", "f32", "u16 × 0.1", "time · unix"],
  consistent: ["const", "ascii", "pad", "u8", "f32"],
  unexplained: ["bytes", "bytes", "bytes"],
};

/** Deterministic, so the wall is the same on every visit and on the server. */
function makeWall(): Chunk[][] {
  let seed = 0x5eed1234;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const pick = <T,>(list: T[]): T => list[Math.floor(rand() * list.length)] as T;
  const rows: Chunk[][] = [];
  let offset = 0;
  for (let r = 0; r < ROWS; r++) {
    const row: Chunk[] = [];
    let col = 0;
    while (col < COLS) {
      const len = Math.min(COLS - col, pick([1, 2, 2, 4, 4, 4, 6, 8]));
      const roll = rand();
      const evidence: EvidenceKey = roll < 0.34 ? "proven" : roll < 0.5 ? "anchored" : roll < 0.82 ? "consistent" : "unexplained";
      const bytes = Array.from({ length: len }, () => (evidence === "consistent" && rand() < 0.35 ? 0 : Math.floor(rand() * 256)));
      row.push({ col, len, bytes, evidence, type: pick(TYPES[evidence]), offset });
      col += len;
      offset += len;
    }
    rows.push(row);
  }
  return rows;
}

export function HeroArt({ host }: { host: RefObject<HTMLElement | null> }) {
  const wall = useMemo(makeWall, []);
  const artRef = useRef<HTMLDivElement>(null);
  const wallRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [readout, setReadout] = useState<{ x: number; y: number; chunk: Chunk } | null>(null);

  useEffect(() => {
    const hostEl = host.current;
    const art = artRef.current;
    const wallEl = wallRef.current;
    if (!hostEl || !art || !wallEl) return;
    let frame = 0;
    let last: PointerEvent | null = null;

    const apply = () => {
      frame = 0;
      if (!last) return;
      const a = art.getBoundingClientRect();
      const x = last.clientX - a.left;
      const y = last.clientY - a.top;
      art.style.setProperty("--mx", `${x}px`);
      art.style.setProperty("--my", `${y}px`);
      if (!reduced) {
        art.style.setProperty("--px", ((x / a.width) - 0.5).toFixed(3));
        art.style.setProperty("--py", ((y / a.height) - 0.5).toFixed(3));
      }
      const w = wallEl.getBoundingClientRect();
      const col = Math.floor((last.clientX - w.left) / CELL_W);
      const row = Math.floor((last.clientY - w.top) / CELL_H);
      const chunk = wall[row]?.find((c) => col >= c.col && col < c.col + c.len);
      const visible = y < a.height * 0.62 && y > 0;
      setReadout(chunk && visible ? { x, y, chunk } : null);
    };
    const onMove = (e: PointerEvent) => {
      last = e;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => setReadout(null);
    hostEl.addEventListener("pointermove", onMove);
    hostEl.addEventListener("pointerdown", onMove);
    hostEl.addEventListener("pointerleave", onLeave);
    return () => {
      hostEl.removeEventListener("pointermove", onMove);
      hostEl.removeEventListener("pointerdown", onMove);
      hostEl.removeEventListener("pointerleave", onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [host, wall, reduced]);

  const renderWall = (decoded: boolean) =>
    wall.map((row, r) => (
      <div className="hexwall__row" key={r}>
        {row.map((c) => (
          <span
            key={c.col}
            className={decoded ? `hexwall__chunk ev ev--${c.evidence}` : "hexwall__chunk"}
            style={{ width: c.len * CELL_W }}
          >
            {c.bytes.map(hex2).join(" ")}
          </span>
        ))}
      </div>
    ));

  const level = readout ? evidenceByKey(readout.chunk.evidence) : null;

  return (
    <div className="hero-art" ref={artRef} aria-hidden="true">
      <div className="hero-art__panels">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={`hero-art__panel hero-art__panel--${i}`} />
        ))}
      </div>
      <div className="hexwall hexwall--raw" ref={wallRef}>
        {renderWall(false)}
      </div>
      <div className="hexmask">
        <div className="hexwall hexwall--decoded">{renderWall(true)}</div>
      </div>
      {readout && level && (
        <div className="hero-readout" style={{ transform: `translate(${readout.x + 16}px, ${readout.y + 16}px)` }}>
          <span className="mono tnum">0x{readout.chunk.offset.toString(16).toUpperCase().padStart(4, "0")}</span>
          <span className="mono">{readout.chunk.type}</span>
          <span className={`ev-chip ev pat ev--${level.key}`}>
            {level.code} {level.name}
          </span>
        </div>
      )}
    </div>
  );
}
