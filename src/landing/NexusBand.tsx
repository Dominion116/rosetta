const TRAIL: { label: string; value: string }[] = [
  { label: "Model", value: "Named by each reply" },
  { label: "Tokens", value: "In and out, per round" },
  { label: "Time", value: "Wall clock, per round" },
  { label: "Verdict", value: "Kept, rejected, or repaired once" },
];

export function NexusBand() {
  return (
    <section id="nexus" className="band" aria-labelledby="nexus-title">
      <div className="container band__inner">
        <div className="band__text">
          <p className="eyebrow band__eyebrow">Fireworks Nexus</p>
          <h2 id="nexus-title" className="display-md band__title">
            Any model may propose. None of them gets the last word.
          </h2>
          <p className="band__lede">
            Proposals come from Nexus Auto, which sends each request to a suitable model, open or closed. If Nexus cannot answer, the server can fall back to Anthropic's Claude. Prompts are written to work on whichever model answers, and every
            answer goes through the same rebuild.
          </p>
        </div>
        <div className="trail" aria-label="What each round records">
          <p className="trail__head mono">Model trail · every round records</p>
          <dl>
            {TRAIL.map((t) => (
              <div key={t.label} className="trail__row">
                <dt className="mono">{t.label}</dt>
                <dd>{t.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
