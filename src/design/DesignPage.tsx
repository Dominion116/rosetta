import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { EVIDENCE } from "../data/site";
import { ArrowRight } from "../components/Icons";

type Swatch = { token: string; role: string; note?: string };

const NEUTRALS: Swatch[] = [
  { token: "--color-canvas", role: "Cards, white sections" },
  { token: "--color-stone", role: "Page and hero background", note: "The sample's pale stone" },
  { token: "--color-surface", role: "Hover on white" },
  { token: "--color-surface-2", role: "Selected rows, gray tiles" },
  { token: "--color-hairline", role: "1px dividers" },
  { token: "--color-hairline-strong", role: "Dividers on stone, secondary buttons" },
  { token: "--color-ink-strong", role: "Headings, values", note: "16.2:1 on stone" },
  { token: "--color-ink", role: "Body text", note: "11.3:1 on stone" },
  { token: "--color-ink-subtle", role: "Secondary text", note: "5.5:1 on stone" },
  { token: "--color-ink-dim", role: "Unlit statement words, large text only", note: "3.4:1 on stone" },
  { token: "--color-inverse", role: "The one filled button", note: "White label 14.6:1" },
  { token: "--color-band", role: "Dark band" },
];

const SECTIONS: { id: string; label: string }[] = [
  { id: "principles", label: "Principles" },
  { id: "colour", label: "Colour" },
  { id: "evidence-tokens", label: "Evidence" },
  { id: "type", label: "Typography" },
  { id: "space", label: "Spacing" },
  { id: "shape", label: "Shape and depth" },
  { id: "components", label: "Components" },
  { id: "motion", label: "Motion" },
  { id: "writing", label: "Writing and access" },
];

const TYPE: { name: string; token: string; spec: string; sample: string; className?: string; style?: CSSProperties }[] = [
  { name: "Display", token: "--text-display", spec: "44 → 72 / 1.0 · 450 · −0.04em", sample: "Prove every byte", className: "display" },
  { name: "Display md", token: "--text-display-md", spec: "36 → 56 / 1.04 · 450 · −0.035em", sample: "Three registers", className: "display-md" },
  { name: "Headline", token: "--text-headline", spec: "28 → 32 / 1.15 · 500 · −0.025em", sample: "What Rosetta will not do", className: "headline" },
  { name: "Statement", token: "--text-statement", spec: "24 → 36 / 1.28 · 400 · −0.025em", sample: "Turns unexplained bytes into fields", style: { fontSize: "var(--text-statement)", letterSpacing: "-0.025em", lineHeight: 1.28 } },
  { name: "Title lg", token: "--text-title-lg", spec: "24 / 1.25 · 500 · −0.02em", sample: "Recalculated and correct", style: { fontSize: "var(--text-title-lg)", fontWeight: 500, letterSpacing: "-0.02em" } },
  { name: "Title", token: "--text-title", spec: "20 / 1.3 · 500 · −0.015em", sample: "Name and export", style: { fontSize: "var(--text-title)", fontWeight: 500, letterSpacing: "-0.015em" } },
  { name: "Body lg", token: "--text-body-lg", spec: "18 / 1.55 · 400 · −0.01em", sample: "Bring three to ten files and a value you remember.", style: { fontSize: "var(--text-body-lg)" } },
  { name: "Body sm", token: "--text-body-sm", spec: "14 / 1.45 · 400", sample: "Each proposal parses and rebuilds every sample.", style: { fontSize: "var(--text-body-sm)" } },
  { name: "Label", token: "--text-label", spec: "13 / 16 · 500", sample: "Rebuilt exactly 1 / 1", style: { fontSize: "var(--text-label)", fontWeight: 500 } },
  { name: "Mono", token: "--font-mono", spec: "Geist Mono 12 · 500, bytes and offsets", sample: "54 4C 4F 47 02 00 03 00", className: "mono", style: { fontSize: "12px" } },
  { name: "Eyebrow", token: "--text-eyebrow", spec: "Geist Mono 11 · 500 · +0.08em · uppercase", sample: "Proof", className: "eyebrow" },
];

const SPACE = ["--space-2xs", "--space-xs", "--space-sm", "--space-md", "--space-lg", "--space-xl", "--space-2xl", "--space-3xl", "--space-4xl", "--space-5xl", "--space-6xl", "--space-7xl"];

const MOTION: { token: string; use: string }[] = [
  { token: "--dur-press", use: "Button press, scale 0.97" },
  { token: "--dur-fast", use: "Hover colour, nav links" },
  { token: "--dur-base", use: "Dropdowns, chevrons" },
  { token: "--dur-slow", use: "Bytes turning from red to green, mobile menu" },
  { token: "--dur-enter", use: "Evidence strip settling" },
  { token: "--dur-hero", use: "Hero entrance, once" },
  { token: "--ease-out", use: "All interface motion" },
  { token: "--ease-out-expo", use: "Entrances and drawn underlines" },
];

function useTokens(tokens: string[]): Record<string, string> {
  const [values, setValues] = useState<Record<string, string>>({});
  useEffect(() => {
    const cs = getComputedStyle(document.documentElement);
    setValues(Object.fromEntries(tokens.map((t) => [t, cs.getPropertyValue(t).trim()])));
  }, []);
  return values;
}

function Block({ id, title, lede, children }: { id: string; title: string; lede?: string; children: ReactNode }) {
  return (
    <section id={id} className="ds-block" aria-labelledby={`${id}-title`}>
      <div className="ds-block__head">
        <h2 id={`${id}-title`} className="headline">
          {title}
        </h2>
        {lede && <p className="muted ds-block__lede">{lede}</p>}
      </div>
      {children}
    </section>
  );
}

export function DesignPage() {
  const evTokens = EVIDENCE.flatMap((l) => [`--ev-${l.key}`, `--ev-${l.key}-strong`, `--ev-${l.key}-ink`, `--ev-${l.key}-text`]);
  const values = useTokens([...NEUTRALS.map((n) => n.token), ...evTokens, ...SPACE, ...MOTION.map((m) => m.token)]);
  const [pressed, setPressed] = useState(0);

  return (
    <div className="ds">
      <header className="ds-hero">
        <div className="container">
          <p className="eyebrow">Rosetta · design system</p>
          <h1 className="display ds-hero__title">Quiet precision, one loud idea</h1>
          <p className="lede ds-hero__lede">
            The tokens and components behind Rosetta. They follow the 71UI rules, take the pale stone, square corners and pastel colour blocks from our reference layout, and
            keep colour for one job: showing how much evidence stands behind each byte.
          </p>
          <nav aria-label="On this page" className="ds-toc">
            <ul>
              {SECTIONS.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="ds-toc__link">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>

      <div className="container ds-body">
        <Block id="principles" title="Principles">
          <ol className="ds-principles">
            <li>
              <strong>Colour means evidence.</strong> Green, blue, amber and red appear only for the four evidence levels. Everything else is stone and ink.
            </li>
            <li>
              <strong>Never colour alone.</strong> Each level also has a pattern and a text label: solid, dotted edge, stripes, crosshatch.
            </li>
            <li>
              <strong>Show the real thing.</strong> Illustrations are built from bytes, fields and values, and they respond to the pointer and keyboard.
            </li>
            <li>
              <strong>Hairlines before boxes.</strong> Structure comes from 1px lines and tonal steps. Shadows only lift things that float.
            </li>
            <li>
              <strong>Honest copy.</strong> Illustrations say they are illustrations. No invented metrics, and “decoded” only when it is true.
            </li>
          </ol>
        </Block>

        <Block id="colour" title="Colour" lede="Cool neutrals on a pale stone page. One filled button colour, the inverse ink.">
          <ul className="ds-swatches">
            {NEUTRALS.map((s) => (
              <li key={s.token} className="ds-swatch">
                <span className="ds-swatch__chip" style={{ background: `var(${s.token})` }} />
                <span className="mono ds-swatch__token">{s.token}</span>
                <span className="mono tnum muted">{values[s.token] ?? ""}</span>
                <span className="ds-swatch__role">{s.role}</span>
                {s.note && <span className="muted ds-swatch__note">{s.note}</span>}
              </li>
            ))}
          </ul>
        </Block>

        <Block id="evidence-tokens" title="Evidence" lede="Four levels, each with a fill for blocks, a strong tone for marks, an ink for text on the fill, and a text tone for large type on stone.">
          <div className="ds-evidence">
            {EVIDENCE.map((l) => (
              <article key={l.key} className="ds-ev">
                <div className={`ds-ev__tile ev pat ev--${l.key}`}>
                  <span className="mono">{l.code}</span>
                  <span className="ds-ev__name">{l.name}</span>
                  <span className="ds-ev__pattern">{l.pattern}</span>
                </div>
                <dl className="ds-ev__tokens">
                  {(["", "-strong", "-ink", "-text"] as const).map((suffix) => {
                    const token = `--ev-${l.key}${suffix}`;
                    return (
                      <div key={token}>
                        <dt>
                          <span className="ds-dot" style={{ background: `var(${token})` }} />
                          <span className="mono">{token}</span>
                        </dt>
                        <dd className="mono tnum muted">{values[token] ?? ""}</dd>
                      </div>
                    );
                  })}
                </dl>
                <p className="ds-ev__rule">{l.short}</p>
              </article>
            ))}
          </div>
        </Block>

        <Block id="type" title="Typography" lede="Inter for everything people read, Geist Mono for bytes, offsets and index labels. Size makes hierarchy, never heavy weights.">
          <ul className="ds-type">
            {TYPE.map((t) => (
              <li key={t.name} className="ds-type__row">
                <div className="ds-type__meta">
                  <span className="ds-type__name">{t.name}</span>
                  <span className="mono muted">{t.token}</span>
                  <span className="mono muted">{t.spec}</span>
                </div>
                <p className={`ds-type__sample ${t.className ?? ""}`} style={t.style}>
                  {t.sample}
                </p>
              </li>
            ))}
          </ul>
        </Block>

        <Block id="space" title="Spacing" lede="A 4px scale. The gap between groups is at least twice the gap inside them. Sections are 64, 96 or 128px apart by width.">
          <ul className="ds-space">
            {SPACE.map((t) => (
              <li key={t}>
                <span className="mono ds-space__token">{t}</span>
                <span className="mono tnum muted ds-space__value">{values[t] ?? ""}</span>
                <span className="ds-space__bar" style={{ width: `var(${t})` }} />
              </li>
            ))}
          </ul>
        </Block>

        <Block id="shape" title="Shape and depth" lede="Architectural corners: 2 to 6px, no pills. Depth by tonal step first, then a hairline ring, and a layered shadow only for things that float.">
          <div className="ds-shapes">
            {[
              { token: "--radius-xs", use: "Blocks, bytes, chips" },
              { token: "--radius-sm", use: "Buttons, cards" },
              { token: "--radius-md", use: "Dropdowns, floating cards" },
            ].map((r) => (
              <div key={r.token} className="ds-shape" style={{ borderRadius: `var(${r.token})` }}>
                <span className="mono">{r.token}</span>
                <span className="muted">{r.use}</span>
              </div>
            ))}
            <div className="ds-shape ds-shape--ring">
              <span className="mono">--shadow-ring</span>
              <span className="muted">Workbench, example cards</span>
            </div>
            <div className="ds-shape ds-shape--md">
              <span className="mono">--shadow-md</span>
              <span className="muted">Dropdowns, readouts, mini cards</span>
            </div>
            <div className="ds-shape ds-shape--slant ev ev--anchored">
              <span className="mono">Slanted shape</span>
              <span>Behind illustrations, leaning toward the pointer</span>
            </div>
          </div>
        </Block>

        <Block id="components" title="Components">
          <div className="ds-components">
            <div className="ds-comp">
              <p className="eyebrow">Buttons</p>
              <div className="ds-row">
                <button type="button" className="btn btn--primary btn--lg">
                  Try an example
                </button>
                <button type="button" className="btn btn--secondary btn--lg">
                  See the examples
                </button>
                <button type="button" className="btn btn--ghost btn--lg">
                  See how it works <ArrowRight />
                </button>
              </div>
              <div className="ds-row">
                <button type="button" className="btn btn--primary">
                  Primary · 40
                </button>
                <button type="button" className="btn btn--secondary btn--sm">
                  Secondary · 32
                </button>
                <button type="button" className="btn btn--secondary btn--sm" aria-disabled="true">
                  Disabled
                </button>
                <span className="muted ds-hint">Disabled shows why nearby: “Opens with the workbench”.</span>
              </div>
            </div>

            <div className="ds-comp">
              <p className="eyebrow">Evidence chips and badges</p>
              <div className="ds-row">
                {EVIDENCE.map((l) => (
                  <span key={l.key} className={`ev-chip ev pat ev--${l.key}`}>
                    {l.code} {l.name}
                  </span>
                ))}
                <span className="badge">Generated, level 1</span>
              </div>
            </div>

            <div className="ds-comp">
              <p className="eyebrow">Bytes and structure</p>
              <div className="ds-row ds-row--tight mono">
                {[
                  ["54", "consistent"],
                  ["4C", "consistent"],
                  ["03", "proven"],
                  ["00", "proven"],
                  ["25", "anchored"],
                  ["09", "anchored"],
                  ["8F", "unexplained"],
                  ["3B", "unexplained"],
                ].map(([b, ev], i) => (
                  <span key={i} className={`hexgrid__byte ev pat ev--${ev}`}>
                    {b}
                  </span>
                ))}
              </div>
              <ul className="structure ds-structure">
                <li style={{ flexGrow: 4 }}>
                  <span className="structure__block ev pat ev--consistent">
                    <span className="structure__name">magic</span>
                    <span className="structure__type mono">4 B</span>
                  </span>
                </li>
                <li style={{ flexGrow: 2 }}>
                  <span className="structure__block ev pat ev--proven">
                    <span className="structure__name">count</span>
                    <span className="structure__type mono">2 B</span>
                  </span>
                </li>
                <li style={{ flexGrow: 2 }}>
                  <span className="structure__block ev pat ev--anchored">
                    <span className="structure__name">temperature</span>
                    <span className="structure__type mono">2 B</span>
                  </span>
                </li>
                <li style={{ flexGrow: 6 }}>
                  <span className="structure__block ev pat ev--unexplained">
                    <span className="structure__name">unknown</span>
                    <span className="structure__type mono">6 B</span>
                  </span>
                </li>
              </ul>
            </div>

            <div className="ds-comp">
              <p className="eyebrow">Links and navigation</p>
              <div className="ds-row">
                <a className="link" href="#components">
                  Drawn underline link
                </a>
                <span className="nav__link">Nav link</span>
                <span className="nav__link is-open">
                  Open group
                </span>
                <a href="/" className="wordmark">
                  <img className="wordmark__mark" src="/logo.svg" alt="Rosetta logo" width={26} height={26} />
                  Rosetta
                </a>
              </div>
              <p className="muted ds-hint">
                Desktop: links with drop-down groups and one dark CTA. Below 1024px: a 44px menu button opens a drop-down with every group as a disclosure and the CTA at the
                bottom. Escape closes it and returns focus.
              </p>
            </div>
          </div>
        </Block>

        <Block id="motion" title="Motion" lede="Motion explains; it never decorates. One authored moment per page: the bytes turning from red to green. All movement is opt-in under reduced motion.">
          <div className="ds-motion">
            <dl className="ds-motion__list">
              {MOTION.map((m) => (
                <div key={m.token}>
                  <dt className="mono">{m.token}</dt>
                  <dd className="mono tnum muted">{values[m.token] ?? ""}</dd>
                  <dd>{m.use}</dd>
                </div>
              ))}
            </dl>
            <div className="ds-motion__demo">
              <div className="ds-motion__track" aria-hidden="true">
                {Array.from({ length: 12 }, (_, i) => (
                  <span
                    key={i}
                    className={`ds-motion__byte ev pat ev--${pressed ? (i % 5 === 3 ? "anchored" : i % 4 === 0 ? "proven" : "consistent") : "unexplained"}`}
                    style={{ transitionDelay: `${i * 40}ms` }}
                  />
                ))}
              </div>
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setPressed((p) => (p ? 0 : 1))}>
                {pressed ? "Reset the bytes" : "Explain the bytes"}
              </button>
            </div>
          </div>
        </Block>

        <Block id="writing" title="Writing and access">
          <div className="ds-columns">
            <ul className="ds-list">
              <li>Sentence case everywhere. Buttons start with a verb and name the outcome.</li>
              <li>Simple words: “Rebuilt exactly”, not “round-trip invariant satisfied”.</li>
              <li>“Decoded” only when nothing is unexplained and the held-out file passes.</li>
              <li>Illustrations are labelled as illustrations.</li>
            </ul>
            <ul className="ds-list">
              <li>Text meets 4.5:1 on the surface it sits on; large text and marks meet 3:1.</li>
              <li>Every control has a visible focus ring, 2px ink with a 2px offset.</li>
              <li>Pointer illustrations also work by keyboard, or say what they show in text.</li>
              <li>Hit areas are at least 40px, 44px on touch. Nothing is hover-only.</li>
            </ul>
          </div>
        </Block>
      </div>
    </div>
  );
}
