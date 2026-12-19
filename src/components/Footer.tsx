const COLUMNS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: "Product",
    links: [
      { label: "How it works", href: "/#how" },
      { label: "Three registers", href: "/#registers" },
      { label: "What you take away", href: "/#outputs" },
      { label: "Examples", href: "/#examples" },
    ],
  },
  {
    title: "Proof",
    links: [
      { label: "Evidence levels", href: "/#evidence" },
      { label: "Built with Nexus", href: "/#nexus" },
      { label: "Limits", href: "/#limits" },
    ],
  },
  {
    title: "Project",
    links: [
      { label: "Open the workbench", href: "/app" },
      { label: "Documentation", href: "/docs" },
      { label: "Design system", href: "/design" },
      { label: "Privacy", href: "/privacy" },
      { label: "Terms of Service", href: "/terms" },
      { label: "Fireworks Nexus", href: "https://fireworks.ai" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer__grid">
          <div className="footer__brand">
            <a href="/" className="wordmark wordmark--lg">
              <img className="wordmark__mark" src="/logo.svg" alt="Rosetta logo" width={34} height={34} />
              Rosetta
            </a>
            <p>Unknown file formats, decoded and proven. Your files stay in your browser.</p>
          </div>
          {COLUMNS.map((col) => (
            <nav key={col.title} aria-label={col.title} className="footer__col">
              <h2 className="footer__title">{col.title}</h2>
              <ul>
                {col.links.map((l) => (
                  <li key={l.label}>
                    <a className="footer__link" href={l.href}>
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="footer__giant" aria-hidden="true">
          Rosetta
        </p>
        <div className="footer__bar">
          <p>Built for the Fireworks Ultra-fast Buildathon, December 2026.</p>
          <p>
            <a className="footer__link" href="/design">
              Design system
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
