import type { EvidenceKey } from "../data/site";
import { ArrowRight } from "../components/Icons";

const SETS: { id: string; name: string; files: string; kind: string; note: string; bar: [EvidenceKey, number][] }[] = [
  {
    id: "spc",
    name: "Galactic SPC spectra",
    files: "7 files",
    kind: "Real",
    note: "Infrared spectra from a 1990s spectroscopy format. The format is publicly documented, so a model may already know it.",
    bar: [["consistent", 8], ["proven", 6], ["anchored", 10], ["consistent", 20], ["anchored", 40], ["consistent", 16]],
  },
  {
    id: "logger",
    name: "Data logger",
    files: "5 files",
    kind: "Generated, level 1",
    note: "A format made up for the benchmark: a header, a record count, fixed records and a checksum. No model has seen it.",
    bar: [["consistent", 10], ["proven", 6], ["consistent", 14], ["anchored", 50], ["proven", 8]],
  },
  {
    id: "export",
    name: "Instrument export",
    files: "5 files",
    kind: "Generated, level 2",
    note: "Another made-up format, with a length-prefixed name and a calibration table before the readings.",
    bar: [["consistent", 8], ["proven", 8], ["consistent", 12], ["anchored", 18], ["consistent", 30], ["unexplained", 8], ["proven", 6]],
  },
];

export function Examples() {
  return (
    <section id="examples" className="section" aria-labelledby="examples-title">
      <div className="container">
        <div className="section-head">
          <h2 id="examples-title" className="display-md">
            Three example sets to start from
          </h2>
          <div className="section-head__aside">
            <p className="eyebrow">Examples</p>
            <p>No account and no upload. The generated formats are the real test, because nobody could have learned them in advance.</p>
          </div>
        </div>
        <ul className="examples">
          {SETS.map((s) => (
            <li key={s.id}>
              <a className="example example--link" href={`/app?example=${s.id}`}>
                <div className="example__top">
                  <span className="badge">{s.kind}</span>
                  {s.files && <span className="mono tnum muted example__files">{s.files}</span>}
                </div>
                <h3 className="example__name">{s.name}</h3>
                <p className="example__note">{s.note}</p>
                <div className="example__bar" aria-hidden="true">
                  {s.bar.map(([ev, w], i) => (
                    <span key={i} className={`ev pat ev--${ev}`} style={{ flexGrow: w }} />
                  ))}
                </div>
                <p className="example__status example__status--go">
                  <span className="status-dot" aria-hidden="true" />
                  Open in the workbench
                  <ArrowRight size={14} className="example__arrow" />
                </p>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
