import { useId, useState } from "react";
import { EVIDENCE, type EvidenceLevel } from "../data/site";
import { ArrowRight } from "../components/Icons";

const STRIPS: Record<EvidenceLevel["key"], string> = {
  proven: "03 00 07 29 AE 41 D2 9C 03 00 07 29 AE 41 D2 9C",
  anchored: "25 09 3A 00 1E 09 3C 00 07 09 3D 00 F0 08 3D 00",
  consistent: "54 4C 4F 47 02 00 00 00 00 00 00 00 00 00 00 00",
  unexplained: "8F 3B C1 07 E2 5A 19 D4 6B 02 F7 A8 33 9E 10 C5",
};

/** Sixteen bytes that settle into place, one by one, when the block opens. */
function ByteStrip({ level }: { level: EvidenceLevel }) {
  return (
    <div className="evstrip mono" aria-hidden="true">
      {STRIPS[level.key].split(" ").map((b, i) => (
        <span key={i} className="evstrip__cell" style={{ animationDelay: `${i * 30}ms` }}>
          {b}
        </span>
      ))}
    </div>
  );
}

function Block({ level, open, onOpen }: { level: EvidenceLevel; open: boolean; onOpen: () => void }) {
  const panelId = useId();
  return (
    <li className={`evblock ev ev--${level.key}`} data-open={open}>
      <h3 className="evblock__heading">
        <button type="button" className="evblock__trigger" aria-expanded={open} aria-controls={panelId} onClick={onOpen}>
          <span className="evblock__code mono">{level.code}</span>
          <ArrowRight size={18} className="evblock__arrow" />
          <span className="evblock__name">{level.name}</span>
          <span className="evblock__pattern">{level.pattern}</span>
        </button>
      </h3>
      <div id={panelId} className="evblock__panel" hidden={!open}>
        <div className="evblock__body">
          <p className="evblock__short">{level.short}</p>
          <p className="evblock__rule">{level.rule}</p>
        </div>
        <div className="evblock__aside">
          <span className={`ev-chip ev pat ev--${level.key} evblock__chip`}>
            {level.code} · {level.pattern}
          </span>
          <ByteStrip level={level} />
          <p className="evblock__example">
            <span className="eyebrow evblock__eyebrow">For example</span>
            {level.example}
          </p>
        </div>
      </div>
    </li>
  );
}

export function EvidenceLevels() {
  const [open, setOpen] = useState<string>("proven");
  return (
    <section id="evidence" className="section section--canvas" aria-labelledby="evidence-title">
      <div className="container">
        <div className="section-head">
          <h2 id="evidence-title" className="display-md">
            Every byte gets a level of evidence
          </h2>
          <div className="section-head__aside">
            <p className="eyebrow">Proof</p>
            <p>Rebuilding a file exactly is only the entry condition. What counts is how much of it is explained, and how.</p>
          </div>
        </div>
        <ul className="evlist">
          {EVIDENCE.map((level) => (
            <Block key={level.key} level={level} open={open === level.key} onOpen={() => setOpen(level.key)} />
          ))}
        </ul>
        <p className="evnote">
          The word <strong>decoded</strong> is used only when nothing is unexplained and the held-out file passes. Otherwise Rosetta says{" "}
          <strong>partly decoded</strong>.
        </p>
      </div>
    </section>
  );
}
