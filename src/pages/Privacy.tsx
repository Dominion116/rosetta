const SECTIONS: { id: string; title: string }[] = [
  { id: "summary", title: "Summary" },
  { id: "browser", title: "What stays in your browser" },
  { id: "model", title: "What leaves your browser" },
  { id: "collect", title: "What we do not collect" },
  { id: "third-parties", title: "Third-party services" },
  { id: "retention", title: "Retention and security" },
  { id: "choices", title: "Your choices" },
  { id: "changes", title: "Changes and contact" },
];

export function Privacy() {
  return (
    <div className="legal-page">
      <header className="page-hero">
        <div className="container">
          <p className="eyebrow">Legal · Privacy</p>
          <h1 className="display-md page-hero__title">Privacy</h1>
          <p className="lede page-hero__lede">
            Rosetta reads files in your browser. Only a small, bounded digest leaves it, and the server keeps nothing. This page explains exactly what is sent, to whom and why.
          </p>
          <p className="page-hero__meta mono">Effective 19 December 2026</p>
        </div>
      </header>

      <div className="container legal-layout">
        <aside className="legal-toc" aria-label="On this page">
          <p className="eyebrow legal-toc__title">On this page</p>
          <ul>
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a className="docs-nav__link" href={`#${s.id}`}>
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </aside>

        <article className="legal-body">
          <section id="summary" className="docs-section">
            <h2 className="headline">Summary</h2>
            <p>
              Rosetta is a buildathon project that decodes unknown binary file formats and proves every byte. The workbench runs in your browser. Your original files are never uploaded to Rosetta's server. For each proposal round, the browser sends a bounded digest to Rosetta's server, which forwards it to Fireworks (or, if Fireworks cannot answer, to Anthropic) to ask a language model for a description patch.
            </p>
            <div className="docs-callout">
              <strong>In one sentence:</strong> your files stay on your device, and only up to 4 KB of hex excerpts per round, with findings, field names, known values and your note, are sent to the model.
            </div>
          </section>

          <section id="browser" className="docs-section">
            <h2 className="headline">What stays in your browser</h2>
            <ul className="docs-list">
              <li>The full bytes of every file you drop or pick.</li>
              <li>The full parsed fields, evidence map, decoded table, chart and rebuilt output.</li>
              <li>Your known values and note, until you start a run or press Start again.</li>
              <li>The run state while the tab is open. There are no accounts, saved projects or server-side storage.</li>
            </ul>
            <p>
              Files are read with the browser File API and processed in memory. Reloading the page clears the run.
            </p>
          </section>

          <section id="model" className="docs-section">
            <h2 className="headline">What leaves your browser</h2>
            <p>
              The Prepare screen shows the digest before a run begins. For each round, the browser sends to <code>POST /api/propose</code> on this site:
            </p>
            <ul className="docs-list">
              <li>The current format description (RDL JSON) and the round number.</li>
              <li>Up to 40 analyser findings, which describe byte ranges and patterns rather than whole files.</li>
              <li>Short hex excerpts of training files: at most 16 excerpts and 4,096 bytes in total per round.</li>
              <li>Known values you typed in, with optional labels and matching byte offsets.</li>
              <li>Up to 5 previous counterexamples, containing sample names, offsets and short expected/actual byte strings.</li>
              <li>Your optional note, up to 500 characters.</li>
            </ul>
            <p>
              The held-out file, when one is used, is never included in findings, excerpts, anchors or failures during the search. It is opened only in your browser for the final held-out test.
            </p>
            <div className="docs-callout">
              <strong>Do not submit sensitive data.</strong> Treat hex excerpts and notes as information you are comfortable sending to a third-party model provider. Rosetta never claims that nothing is sent; the digest is shown so you can decide.
            </div>
          </section>

          <section id="collect" className="docs-section">
            <h2 className="headline">What we do not collect</h2>
            <ul className="docs-list">
              <li>No accounts, names, email addresses or payment details.</li>
              <li>No cookies, analytics, advertising trackers or fingerprinting scripts.</li>
              <li>No original files on the server.</li>
              <li>No logging or storage of prompts, excerpts, notes, findings or model replies by the server function. The function is stateless.</li>
            </ul>
          </section>

          <section id="third-parties" className="docs-section">
            <h2 className="headline">Third-party services</h2>
            <div className="docs-table-wrap">
              <table className="docs-table">
                <thead>
                  <tr>
                    <th scope="col">Service</th>
                    <th scope="col">When it is used</th>
                    <th scope="col">What it receives</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Vercel</td>
                    <td>Hosting the static site and the <code>/api/propose</code> function.</td>
                    <td>Standard request metadata such as IP address, user agent and request time, needed to deliver and protect the service, under Vercel's own terms.</td>
                  </tr>
                  <tr>
                    <td>Anthropic</td>
                    <td>Only as a backup: when Fireworks cannot answer a proposal round and the server is configured with an Anthropic key.</td>
                    <td>The digest described above, sent from the server to Anthropic's Messages API under Anthropic's terms and privacy policy.</td>
                  </tr>
                  <tr>
                    <td>Fireworks AI</td>
                    <td>When a proposal round calls Nexus Auto (<code>model: "auto"</code>), the primary model.</td>
                    <td>The digest described above, sent from the server to Fireworks' inference API under Fireworks' terms and privacy policy.</td>
                  </tr>
                  <tr>
                    <td>GitHub raw content</td>
                    <td>When you open the Galactic SPC spectra example.</td>
                    <td>A request for the seven public sample files from <code>raw.githubusercontent.com</code>. Those files are downloaded to your browser and parsed locally.</td>
                  </tr>
                  <tr>
                    <td>Google Fonts</td>
                    <td>When the page loads its typefaces.</td>
                    <td>A request to <code>fonts.googleapis.com</code> and <code>fonts.gstatic.com</code> for Inter and Geist Mono, under Google's terms.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section id="retention" className="docs-section">
            <h2 className="headline">Retention and security</h2>
            <p>
              Rosetta's server stores nothing from a run. Request metadata processed by Vercel and any processing by Anthropic or Fireworks are retained under those providers' policies. The model provider's API key lives only in the deployment environment and is never sent to the browser, logged or included in a response.
            </p>
            <p>
              Because the service is a demonstration with no account system, do not use it for confidential, regulated or personal data.
            </p>
          </section>

          <section id="choices" className="docs-section">
            <h2 className="headline">Your choices</h2>
            <ul className="docs-list">
              <li>You can stop a run at any time; stopping keeps the best result so far and makes no further model calls.</li>
              <li>You can remove known values or clear the note before starting.</li>
              <li>You can close the tab to clear everything held in the browser.</li>
              <li>You can use the offline engine and tests without making any model call.</li>
            </ul>
          </section>

          <section id="changes" className="docs-section">
            <h2 className="headline">Changes and contact</h2>
            <p>
              This page describes the current behaviour of the live demo. If the data flow changes, the effective date at the top will change with it. Questions or requests can be raised through the project's GitHub issue tracker at <code>github.com/Dominion116/rosetta/issues</code>.
            </p>
            <p>
              See also the <a className="link" href="/terms">Terms of Service</a> and the <a className="link" href="/docs">documentation</a>.
            </p>
          </section>
        </article>
      </div>
    </div>
  );
}
