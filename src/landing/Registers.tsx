import { useEffect, useMemo, useState } from "react";
import { DEMO_FILE, fieldAt, hex2, type DemoField } from "../data/sampleFile";
import { evidenceByKey, type EvidenceKey } from "../data/site";
import { useInView, useReducedMotion } from "../hooks/motion";
import { ReplayIcon } from "../components/Icons";

const { bytes, fields } = DEMO_FILE;
const TOTAL = bytes.length;
const ROW = 16;
const STEP_MS = 40;

export function Registers() {
  const reduced = useReducedMotion();
  const [ref, inView] = useInView<HTMLDivElement>({ threshold: 0.35 });
  const [revealed, setRevealed] = useState(0);
  const [run, setRun] = useState(0);
  const [active, setActive] = useState<string | null>(null);

  // The page's one authored moment: fields are explained one by one, red giving way.
  useEffect(() => {
    if (!inView) return;
    if (reduced) {
      setRevealed(fields.length);
      return;
    }
    setRevealed(0);
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      setRevealed(i);
      if (i >= fields.length) window.clearInterval(id);
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, [inView, reduced, run]);

  const evidenceOf = (f: DemoField, index: number): EvidenceKey => (index < revealed ? f.evidence : "unexplained");
  const done = revealed >= fields.length;

  const stats = useMemo(() => {
    let unexplained = 0;
    let strong = 0;
    fields.forEach((f, i) => {
      const ev = i < revealed ? f.evidence : "unexplained";
      if (ev === "unexplained") unexplained += f.length;
      if (ev === "proven" || ev === "anchored") strong += f.length;
    });
    return { unexplained: Math.round((unexplained / TOTAL) * 100), strong: Math.round((strong / TOTAL) * 100) };
  }, [revealed]);

  const activeField = fields.find((f) => f.id === active) ?? null;
  const activeIndex = activeField ? fields.indexOf(activeField) : -1;
  const activeLevel = activeField ? evidenceByKey(evidenceOf(activeField, activeIndex)) : null;

  const shown = fields.slice(0, revealed);
  const remaining = TOTAL - (shown.length ? (shown[shown.length - 1] as DemoField).start + (shown[shown.length - 1] as DemoField).length : 0);
  const header = fields.filter((f) => f.record === undefined);
  const records = [0, 1, 2].map((r) => fields.filter((f) => f.record === r));
  const isShown = (f: DemoField) => fields.indexOf(f) < revealed;

  const focusProps = (id: string) => ({
    onPointerEnter: () => setActive(id),
    onFocus: () => setActive(id),
    "data-active": active === id,
  });

  return (
    <section id="registers" className="section" aria-labelledby="registers-title">
      <div className="container">
        <div className="section-head">
          <h2 id="registers-title" className="display-md">
            One file, three scripts
          </h2>
          <div className="section-head__aside">
            <p className="eyebrow">The workbench</p>
            <p>The Rosetta Stone carries one text in three scripts. Rosetta shows a file the same way. Point at anything in one register and it lights up in the other two.</p>
          </div>
        </div>

        <div className="bench" ref={ref} onPointerLeave={() => setActive(null)}>
          <div className="bench__bar">
            <p className="bench__figures tnum" role="status">
              <span>
                Rebuilt exactly <strong>1 / 1</strong>
              </span>
              <span>
                Unexplained <strong>{stats.unexplained}%</strong>
              </span>
              <span>
                Proven or anchored <strong>{stats.strong}%</strong>
              </span>
            </p>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => setRun((r) => r + 1)} disabled={!done && inView}>
              <ReplayIcon size={14} />
              Replay the rebuild
            </button>
          </div>

          <div className="bench__body">
            <div className="register">
              <p className="register__label eyebrow">Bytes</p>
              <div className="hexgrid mono tnum" aria-label="File bytes in hex">
                {Array.from({ length: Math.ceil(TOTAL / ROW) }, (_, r) => (
                  <div className="hexgrid__row" key={r}>
                    <span className="hexgrid__offset">{(r * ROW).toString(16).toUpperCase().padStart(4, "0")}</span>
                    {bytes.slice(r * ROW, r * ROW + ROW).map((b, c) => {
                      const off = r * ROW + c;
                      const f = fieldAt(off) as DemoField;
                      const ev = evidenceOf(f, fields.indexOf(f));
                      return (
                        <span
                          key={c}
                          className={`hexgrid__byte ev pat ev--${ev}`}
                          data-active={active === f.id}
                          onPointerEnter={() => setActive(f.id)}
                        >
                          {hex2(b)}
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            <div className="register">
              <p className="register__label eyebrow">Structure</p>
              <ul className="structure">
                {shown.map((f, i) => (
                  <li key={f.id} style={{ flexGrow: f.length }}>
                    <button type="button" className={`structure__block ev pat ev--${evidenceOf(f, i)}`} {...focusProps(f.id)}>
                      <span className="structure__name">{f.name.replace(/^readings\[(\d)\]\./, "[$1].")}</span>
                      <span className="structure__type mono">{f.length} B</span>
                    </button>
                  </li>
                ))}
                {remaining > 0 && (
                  <li style={{ flexGrow: remaining }}>
                    <span className="structure__block ev pat ev--unexplained">
                      <span className="structure__name">unknown</span>
                      <span className="structure__type mono">{remaining} B</span>
                    </span>
                  </li>
                )}
              </ul>
            </div>

            <div className="register">
              <p className="register__label eyebrow">Meaning</p>
              {revealed === 0 ? (
                <p className="meaning__empty">Nothing decoded yet. {TOTAL} bytes unexplained.</p>
              ) : (
                <div className="meaning">
                  <dl className="meaning__header">
                    {header.filter(isShown).map((f) => (
                      <div key={f.id} className="meaning__pair" data-active={active === f.id} onPointerEnter={() => setActive(f.id)}>
                        <dt>{f.name}</dt>
                        <dd className="tnum">{f.value}</dd>
                      </div>
                    ))}
                  </dl>
                  <table className="meaning__table tnum">
                    <caption className="sr-only">Decoded readings</caption>
                    <thead>
                      <tr>
                        <th scope="col">Time (UTC)</th>
                        <th scope="col" className="num">
                          Temperature
                        </th>
                        <th scope="col" className="num">
                          Humidity
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {records.map((rec, r) => (
                        <tr key={r}>
                          {rec.map((f, c) => (
                            <td key={f.id} className={c > 0 ? "num" : undefined} data-active={active === f.id} onPointerEnter={() => setActive(f.id)}>
                              {isShown(f) ? f.value : "…"}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <p className="bench__detail" aria-live="polite">
            {activeField && activeLevel ? (
              <>
                <span className="mono">{activeField.name}</span>
                <span className="muted mono">{activeField.type}</span>
                <span className="muted mono tnum">
                  0x{hex2(activeField.start)}–0x{hex2(activeField.start + activeField.length - 1)}
                </span>
                <span className={`ev-chip ev pat ev--${activeLevel.key}`}>
                  {activeLevel.code} {activeLevel.name}
                </span>
                <span>{activeIndex < revealed ? activeField.why : "Not reached yet."}</span>
              </>
            ) : (
              <span className="muted">Point at a byte, a block or a value. On a keyboard, tab through the structure blocks.</span>
            )}
          </p>
        </div>
        <p className="bench__caption muted">An illustration: a made-up weather-logger file of {TOTAL} bytes, with a header, three readings and a CRC-32.</p>
      </div>
    </section>
  );
}
