const KINDS: { name: string; ext: string }[] = [
  { name: "Lab spectrometers", ext: ".spc" },
  { name: "Weather loggers", ext: ".dat" },
  { name: "Synthesiser patches", ext: ".syx" },
  { name: "Old game saves", ext: ".sav" },
  { name: "Survey instruments", ext: ".raw" },
  { name: "Retired CAD tools", ext: ".drw" },
  { name: "Audio samplers", ext: ".smp" },
  { name: "Chromatographs", ext: ".cdf" },
  { name: "Factory test rigs", ext: ".log" },
  { name: "Forgotten databases", ext: ".db" },
];

export function FileKinds() {
  return (
    <section className="kinds" aria-labelledby="kinds-title">
      <div className="container">
        <h2 id="kinds-title" className="eyebrow kinds__title">
          Made for the files left behind by
        </h2>
        <ul className="kinds__grid">
          {KINDS.map((k) => (
            <li key={k.name} className="kinds__cell">
              <span className="kinds__name">{k.name}</span>
              <span className="kinds__ext mono">{k.ext}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
