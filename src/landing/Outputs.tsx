import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { EvidenceKey } from "../data/site";
import { Spectrum } from "./Spectrum";

/** A card on a slanted colour shape, after the sample's case-study grid. The shape leans toward the pointer. */
function Showcase({ tone, lead, rest, tag, children, wide }: { tone: EvidenceKey; lead: string; rest: string; tag: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const onMove = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== "mouse") return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--sx", (((e.clientX - r.left) / r.width) - 0.5).toFixed(3));
    el.style.setProperty("--sy", (((e.clientY - r.top) / r.height) - 0.5).toFixed(3));
  };
  const onLeave = () => {
    ref.current?.style.setProperty("--sx", "0");
    ref.current?.style.setProperty("--sy", "0");
  };
  return (
    <article ref={ref} className={`show${wide ? " show--wide" : ""}`} onPointerMove={onMove} onPointerLeave={onLeave}>
      <div className="show__stage">
        <span className={`show__shape show__shape--back ev ev--${tone}`} aria-hidden="true" />
        <span className={`show__shape show__shape--front ev ev--${tone}`} aria-hidden="true" />
        <div className="show__ui">{children}</div>
      </div>
      <h3 className="show__title">
        <span aria-hidden="true">→ </span>
        <span className="muted">{lead}</span> {rest}
      </h3>
      <p className="show__tag mono">{tag}</p>
    </article>
  );
}

const ROWS: [string, string, string][] = [
  ["2019-07-01 10:00", "23.41", "58"],
  ["2019-07-01 10:15", "23.18", "60"],
  ["2019-07-01 10:30", "22.95", "61"],
  ["2019-07-01 10:45", "22.80", "61"],
];

function TableUi() {
  const cols: { name: string; ev: EvidenceKey; label: string }[] = [
    { name: "time", ev: "consistent", label: "E1" },
    { name: "temperature_c", ev: "anchored", label: "E2" },
    { name: "humidity_pct", ev: "consistent", label: "E1" },
  ];
  return (
    <div className="mini mini--table">
      <p className="mini__file mono">readings.csv</p>
      <table className="tnum">
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th key={c.name} scope="col" className={i ? "num" : undefined}>
                <span className="mono">{c.name}</span>
                <span className={`ev-chip ev pat ev--${c.ev}`}>{c.label}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r[0]}>
              <td className="mono">{r[0]}</td>
              <td className="num mono">{r[1]}</td>
              <td className="num mono">{r[2]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const RDL: { text: string; ev?: EvidenceKey }[] = [
  { text: '{ "name": "magic",   "type": "const", "hex": "544c4f47" },', ev: "consistent" },
  { text: '{ "name": "count",   "type": "int", "bits": 16,', ev: "proven" },
  { text: '  "derived": { "countOf": "readings" } },', ev: "proven" },
  { text: '{ "name": "device",  "type": "text", "length": "nameLen" },', ev: "consistent" },
  { text: '{ "name": "temperature", "type": "int", "bits": 16,', ev: "anchored" },
  { text: '  "signed": true, "scale": 0.01, "unit": "°C" },', ev: "anchored" },
  { text: '{ "name": "crc", "type": "checksum", "algorithm": "crc32" }', ev: "proven" },
];

function FormatUi() {
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div className="mini mini--code" onPointerLeave={() => setHover(null)}>
      <p className="mini__file mono">logger.rdl.json</p>
      <pre className="mono">
        {RDL.map((l, i) => (
          <span key={i} className={`code-line ev--${l.ev ?? "consistent"}`} data-hover={hover === i} onPointerEnter={() => setHover(i)}>
            <span className={`code-line__mark ev pat ev--${l.ev ?? "consistent"}`} aria-hidden="true" />
            {l.text}
            {"\n"}
          </span>
        ))}
      </pre>
    </div>
  );
}

function LeftoverUi() {
  const items: { range: string; what: string; ev: EvidenceKey; label: string }[] = [
    { range: "0x0040–0x007F", what: "Varies in every file. Nothing explains it yet.", ev: "unexplained", label: "E0" },
    { range: "0x0012–0x0015", what: "Ambiguous: one u32, or two u16.", ev: "consistent", label: "E1" },
    { range: "0x0200–0x020F", what: "Likely compressed. Rosetta stops here.", ev: "unexplained", label: "E0" },
  ];
  return (
    <div className="mini mini--list">
      <p className="mini__file mono">Still open · 3</p>
      <ul>
        {items.map((it) => (
          <li key={it.range}>
            <span className={`ev-chip ev pat ev--${it.ev}`}>{it.label}</span>
            <span className="mono tnum">{it.range}</span>
            <span className="muted">{it.what}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Outputs() {
  return (
    <section id="outputs" className="section section--canvas" aria-labelledby="outputs-title">
      <div className="container">
        <div className="section-head">
          <h2 id="outputs-title" className="display-md">
            What you take away
          </h2>
          <div className="section-head__aside">
            <p>Every export carries its evidence, so anyone can see how each value was read and how sure Rosetta is.</p>
            <a href="/#examples" className="btn btn--secondary">
              See the examples
            </a>
          </div>
        </div>
        <div className="showgrid">
          <div className="showgrid__col">
            <Showcase tone="anchored" lead="Spectra come out" rest="as a chart and a CSV" tag="Chart · illustration">
              <div className="mini mini--chart">
                <p className="mini__file mono">spectrum · absorbance</p>
                <Spectrum />
              </div>
            </Showcase>
            <Showcase tone="proven" lead="A format description" rest="you can keep and reuse" tag="RDL JSON · Kaitai later">
              <FormatUi />
            </Showcase>
          </div>
          <div className="showgrid__col showgrid__col--offset">
            <Showcase tone="consistent" lead="Every column" rest="says how it was read" tag="CSV and JSON">
              <TableUi />
            </Showcase>
            <Showcase tone="unexplained" lead="What is left" rest="is listed, never hidden" tag="Open questions">
              <LeftoverUi />
            </Showcase>
          </div>
        </div>
      </div>
    </section>
  );
}
