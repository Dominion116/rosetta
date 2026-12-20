const SECTIONS: { id: string; title: string }[] = [
  { id: "agreement", title: "Agreement" },
  { id: "service", title: "What Rosetta is" },
  { id: "use", title: "Acceptable use" },
  { id: "content", title: "Your files and content" },
  { id: "output", title: "Model output and evidence" },
  { id: "third-parties", title: "Third-party services" },
  { id: "availability", title: "Availability and changes" },
  { id: "ip", title: "Intellectual property" },
  { id: "disclaimer", title: "Disclaimer and liability" },
  { id: "contact", title: "Contact" },
];

export function Terms() {
  return (
    <div className="legal-page">
      <header className="page-hero">
        <div className="container">
          <p className="eyebrow">Legal · Terms</p>
          <h1 className="display-md page-hero__title">Terms of Service</h1>
          <p className="lede page-hero__lede">
            Plain-language terms for using the Rosetta demo: what you may do with it, what it does and does not promise, and how third-party services fit in.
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
          <section id="agreement" className="docs-section">
            <h2 className="headline">Agreement</h2>
            <p>
              By opening or using Rosetta at <code>rosetta-lake.vercel.app</code>, you agree to these terms. If you do not agree, do not use the service. These terms cover the hosted demo and its public API endpoint; the source code is also available under its own licence.
            </p>
          </section>

          <section id="service" className="docs-section">
            <h2 className="headline">What Rosetta is</h2>
            <p>
              Rosetta is a demonstration project built for the Fireworks Ultra-fast Buildathon. It helps you inspect small, uncompressed, record-style binary files by proposing a format description, proving it by parsing and rebuilding every sample, and reporting evidence for every byte. The service is provided free of charge for evaluation and demonstration.
            </p>
            <div className="docs-callout">
              <strong>It is a demonstration, not a production data-recovery service.</strong> Do not rely on it as your only copy of important data, and keep your original files.
            </div>
          </section>

          <section id="use" className="docs-section">
            <h2 className="headline">Acceptable use</h2>
            <p>You agree to use Rosetta only for lawful purposes and only on files you have the right to examine. In particular, you must not:</p>
            <ul className="docs-list">
              <li>Submit files you do not own or lack permission to analyse.</li>
              <li>Use Rosetta to break encryption, licensing, copy protection or access controls. Rosetta does not attempt this, and doing so is outside its scope.</li>
              <li>Submit malware, illegal content or other people's personal or confidential data.</li>
              <li>Attempt to disrupt, overload, scrape or bypass the service's limits, rate limits or security controls.</li>
              <li>Use the service to build or distribute unlawful material or to infringe the rights of others.</li>
            </ul>
            <p>
              The service enforces limits such as 1 MB per file, 10 files per run, 4 KB of excerpts per round and 12 rounds per run. You must not try to circumvent them.
            </p>
          </section>

          <section id="content" className="docs-section">
            <h2 className="headline">Your files and content</h2>
            <p>
              You keep all rights in the files you submit and in the results generated from them. You grant Rosetta only the limited permission needed to process the digest you send, call the model provider and return a proposal. Original files stay in your browser; the server is stateless.
            </p>
            <p>
              You are responsible for making sure you have the right to send the excerpts, findings and notes that make up a digest to a third-party model provider. Do not include sensitive or personal data in files or notes.
            </p>
          </section>

          <section id="output" className="docs-section">
            <h2 className="headline">Model output and evidence</h2>
            <p>
              Rosetta asks a language model to propose format descriptions. Proposals can be wrong, incomplete or rejected. Rosetta's engine checks each accepted description by parsing and rebuilding every training sample, and the held-out test checks a file the model never saw, but these checks cannot prove that an interpretation is semantically correct for your domain.
            </p>
            <p>
              Evidence labels describe how strongly the bytes are supported by the checks, not a guarantee of correctness. Do not use Rosetta as the sole basis for medical, safety, legal, financial or scientific decisions. Verify important values independently.
            </p>
          </section>

          <section id="third-parties" className="docs-section">
            <h2 className="headline">Third-party services</h2>
            <p>
              Rosetta relies on Vercel for hosting and serverless functions, Anthropic or Fireworks AI for model inference, depending on how the server is configured, GitHub for sample files and source hosting, and Google Fonts for typefaces. Your use of those services through Rosetta is also subject to their terms and privacy policies. Rosetta is not responsible for third-party outages, model behaviour or changes to third-party APIs.
            </p>
          </section>

          <section id="availability" className="docs-section">
            <h2 className="headline">Availability and changes</h2>
            <p>
              The service is offered as-is and may be changed, limited, suspended or shut down at any time, especially after the buildathon. There is no uptime guarantee, support commitment or service level. We may change these terms; the effective date at the top will change when we do. Continued use after a change means you accept the updated terms.
            </p>
          </section>

          <section id="ip" className="docs-section">
            <h2 className="headline">Intellectual property</h2>
            <p>
              The Rosetta source code is released under the MIT licence, except for third-party sample files and tools that keep their own licences. The SPC sample files come from a GPL-3.0 project and are downloaded at runtime rather than redistributed in this repository. Kaitai Struct is GPL-3.0-or-later and is not included in the shipped bundle. Product names and marks belong to their respective owners.
            </p>
          </section>

          <section id="disclaimer" className="docs-section">
            <h2 className="headline">Disclaimer and liability</h2>
            <p>
              The service is provided “as is” and “as available”, without warranties of any kind, whether express or implied, including fitness for a particular purpose, accuracy, or uninterrupted availability. To the fullest extent permitted by law, the project owner is not liable for any indirect, incidental, special or consequential loss, or for lost data, profits or business, arising from your use of Rosetta.
            </p>
            <p>
              Because the service is free, the total liability for any claim relating to it is limited to zero. Some jurisdictions do not allow certain exclusions, so parts of this section may not apply to you.
            </p>
          </section>

          <section id="contact" className="docs-section">
            <h2 className="headline">Contact</h2>
            <p>
              Questions about these terms can be raised through the project's GitHub issue tracker at <code>github.com/Dominion116/rosetta/issues</code>. See also the <a className="link" href="/privacy">Privacy page</a> and the <a className="link" href="/docs">documentation</a>.
            </p>
          </section>
        </article>
      </div>
    </div>
  );
}
