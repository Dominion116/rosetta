import { Fragment } from "react";
import type { EvidenceKey } from "../data/site";
import { useReducedMotion, useScrollProgress } from "../hooks/motion";

type Word = { text: string; ev?: EvidenceKey };

const WORDS: Word[] = [
  ..."Rosetta turns".split(" ").map((text) => ({ text })),
  { text: "unexplained", ev: "unexplained" },
  ..."bytes into".split(" ").map((text) => ({ text })),
  { text: "consistent", ev: "consistent" },
  ..."fields,".split(" ").map((text) => ({ text })),
  { text: "anchors", ev: "anchored" },
  ..."them to values you know, and keeps only what it can".split(" ").map((text) => ({ text })),
  { text: "prove", ev: "proven" },
  ..."by rebuilding every file exactly.".split(" ").map((text) => ({ text })),
];

export function Statement() {
  const [ref, progress] = useScrollProgress<HTMLParagraphElement>();
  const reduced = useReducedMotion();
  const lit = reduced ? WORDS.length : Math.round(progress * WORDS.length);

  return (
    <section className="statement" aria-label="What Rosetta does">
      <div className="container">
        <p ref={ref} className="statement__text">
          <span className="statement__arrow" aria-hidden="true">
            →{" "}
          </span>
          {WORDS.map((w, i) => (
            <Fragment key={i}>
              <span className={`statement__word${i < lit ? " is-lit" : ""}${w.ev ? ` statement__key statement__key--${w.ev}` : ""}`}>
                {w.text}
                {w.ev && <span className={`statement__mark ev pat ev--${w.ev}`} aria-hidden="true" />}
              </span>{" "}
            </Fragment>
          ))}
        </p>
      </div>
    </section>
  );
}
