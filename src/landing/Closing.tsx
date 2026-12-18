const LIMITS: { title: string; text: string }[] = [
  { title: "Encrypted files", text: "Rosetta never tries to break encryption, licensing or copy protection." },
  { title: "Unknown compression", text: "It marks where a compressed region starts and ends, says so, and stops there." },
  { title: "Programs and captures", text: "Executables, firmware and network captures are out of scope." },
  { title: "Large files", text: "Up to 1 MB each, 3 to 10 files at a time. They stay in your browser." },
];

export function Limits() {
  return (
    <section id="limits" className="section section--canvas" aria-labelledby="limits-title">
      <div className="container limits">
        <div>
          <h2 id="limits-title" className="headline">
            What Rosetta will not do
          </h2>
          <p className="limits__lede muted">Saying where it stops is part of the proof.</p>
        </div>
        <ul className="limits__list">
          {LIMITS.map((l) => (
            <li key={l.title}>
              <h3 className="limits__title">{l.title}</h3>
              <p className="muted">{l.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Closing() {
  return (
    <section className="closing" aria-labelledby="closing-title">
      <div className="container closing__inner">
        <h2 id="closing-title" className="display-md">
          Have files nobody can read any more?
        </h2>
        <div className="closing__side">
          <p className="lede">Bring three to ten of them, and a value or two you remember. Rosetta does the rest, and shows its working.</p>
          <a href="/#examples" className="btn btn--primary btn--lg">
            Try an example
          </a>
        </div>
      </div>
    </section>
  );
}
