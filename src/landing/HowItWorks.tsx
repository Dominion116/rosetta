import { CheckIcon, CrossIcon } from "../components/Icons";

const STEPS: { name: string; by: "Code" | "Model"; text: string }[] = [
  { name: "Analyse", by: "Code", text: "Eleven analysers look for strings, counts, sizes, record lengths, checksums, timestamps and the values you typed in." },
  { name: "Propose", by: "Model", text: "Fireworks Nexus Auto reads a short digest, never your whole files, and proposes up to three changes to the description." },
  { name: "Check", by: "Code", text: "Each proposal parses and rebuilds every sample. One wrong byte rejects it, with the offset and the field to blame." },
  { name: "Keep or reject", by: "Code", text: "A proposal survives only if it explains more bytes, or explains them with stronger evidence." },
  { name: "Held-out test", by: "Code", text: "With four or more samples, one is kept back from everything until the end. It has to rebuild too." },
  { name: "Name and export", by: "Model", text: "A last pass may rename fields and add units. It can change nothing else." },
];

const ROUNDS: { n: number; ok: boolean; what: string; result: string }[] = [
  { n: 3, ok: true, what: "count before records", result: "61% → 34% unexplained" },
  { n: 4, ok: false, what: "record of 8 bytes", result: "differs at 0x2F in file 3" },
  { n: 5, ok: true, what: "record of 7 bytes", result: "34% → 9% unexplained" },
  { n: 6, ok: true, what: "CRC-32 over the whole file", result: "9% → 0% unexplained" },
];

export function HowItWorks() {
  return (
    <section id="how" className="section section--canvas" aria-labelledby="how-title">
      <div className="container">
        <div className="section-head">
          <h2 id="how-title" className="display-md">
            The model proposes, and code decides
          </h2>
          <div className="section-head__aside">
            <p className="eyebrow">How it works</p>
            <p>The loop starts with the whole file as one unknown block. Every step may only explain more of it, and the rebuild never breaks on the way.</p>
          </div>
        </div>

        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s.name} className="steps__item">
              <span className="steps__num mono tnum">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="steps__name">{s.name}</h3>
              <span className={`steps__by mono steps__by--${s.by.toLowerCase()}`}>{s.by}</span>
              <p className="steps__text">{s.text}</p>
            </li>
          ))}
        </ol>

        <figure className="rounds">
          <figcaption className="rounds__caption">
            <span className="eyebrow">Rounds, as the workbench lists them</span>
            <span className="muted">An illustration, not a recorded run</span>
          </figcaption>
          <ul>
            {ROUNDS.map((r) => (
              <li key={r.n} className="rounds__row" data-ok={r.ok}>
                <span className="mono tnum rounds__n">Round {r.n}</span>
                <span className={`rounds__verdict ev ev--${r.ok ? "proven" : "unexplained"}`}>
                  {r.ok ? <CheckIcon size={14} /> : <CrossIcon size={14} />}
                  {r.ok ? "Kept" : "Rejected"}
                </span>
                <span className="rounds__what">{r.what}</span>
                <span className="rounds__result mono tnum">{r.result}</span>
              </li>
            ))}
          </ul>
        </figure>
      </div>
    </section>
  );
}
