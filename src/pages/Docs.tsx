import { EvidenceChip } from "../app/EvidenceChip";

const NAV_GROUPS: { title: string; items: { id: string; label: string }[] }[] = [
  {
    title: "Start here",
    items: [
      { id: "overview", label: "Overview" },
      { id: "quick-start", label: "Quick start" },
      { id: "examples", label: "Examples" },
    ],
  },
  {
    title: "Proof",
    items: [
      { id: "evidence", label: "Evidence levels" },
      { id: "rules", label: "Rules against cheating" },
      { id: "held-out", label: "Held-out test" },
    ],
  },
  {
    title: "Description",
    items: [
      { id: "rdl", label: "RDL nodes" },
      { id: "derived", label: "Derived fields" },
      { id: "exactness", label: "Exactness details" },
    ],
  },
  {
    title: "Loop and API",
    items: [
      { id: "analysers", label: "Analysers" },
      { id: "loop", label: "Proposal loop" },
      { id: "api", label: "POST /api/propose" },
      { id: "exports", label: "Exports" },
    ],
  },
  {
    title: "Reference",
    items: [
      { id: "limits", label: "Limits and non-goals" },
      { id: "development", label: "Development" },
      { id: "privacy", label: "Privacy and cost" },
    ],
  },
];

const RDL_NODES: [string, string][] = [
  ["struct", "Ordered, named fields."],
  ["int", "8, 16, 32 or 64 bits; signed or unsigned; either endian; optional scale, offset, shared exponent or derived relation."],
  ["float", "32 or 64 bits. Raw bits are preserved, so NaN payloads and negative zero survive."],
  ["text", "ascii, utf8 or utf16le; fixed length, field-referenced length, toEnd or zero-terminated. Invalid text fails the parse."],
  ["const", "Exact bytes that must match in every sample."],
  ["array", "Item node with a literal count, a field reference or toEnd."],
  ["switch", "Chooses a node by an earlier field's value. A missing case is a clear parse error."],
  ["checksum", "CRC-32, Adler-32, CRC-16 (CCITT-FALSE, MODBUS, ARC), sum8 or xor8 over a byte range."],
  ["time", "Integer time with unix-s, unix-ms, Windows FILETIME or OLE epoch."],
  ["pad", "A run of zero bytes of known length. Counts as E1; a non-zero byte fails the parse."],
  ["unknown", "Unexplained bytes of known length. Always E0."],
];

const ANALYSERS: [string, string][] = [
  ["Alignment", "Common prefix and suffix, constant byte ranges."],
  ["Strings", "ASCII runs that repeat across samples."],
  ["Checksums", "CRC-32, Adler-32, CRC-16 variants, sum8 and xor8 over likely ranges."],
  ["Record period", "Repeating record length by autocorrelation, excluding trailing checksums."],
  ["Counts", "Integers equal to the record count, with header and checksum offsets."],
  ["Size relations", "Integers equal to file size, data size or bytes remaining."],
  ["Offsets", "Integers pointing at data borders inside the file."],
  ["Timestamps", "Increasing 32-bit unix seconds inside records."],
  ["Number types", "Smooth signed 16-bit, small u8 and constant columns."],
  ["Entropy", "Known compression signatures and high-entropy regions."],
  ["Anchor search", "Known values across widths, byte orders and scales 1, 0.1, 0.01, 0.001."],
];

export function Docs() {
  return (
    <div className="docs-page">
      <header className="page-hero">
        <div className="container">
          <p className="eyebrow">Documentation · Rosetta</p>
          <h1 className="display-md page-hero__title">How Rosetta works, from raw bytes to proof</h1>
          <p className="lede page-hero__lede">
            A practical guide to the workbench, the description language, the evidence rules and the proposal loop. Everything here describes the live app and the code in this repository.
          </p>
          <div className="docs-hero-chips">
            <EvidenceChip level="proven" />
            <EvidenceChip level="anchored" />
            <EvidenceChip level="consistent" />
            <EvidenceChip level="unexplained" />
          </div>
        </div>
      </header>

      <div className="container docs-layout">
        <aside className="docs-nav" aria-label="Documentation sections">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="docs-nav__group">
              <p className="eyebrow docs-nav__title">{group.title}</p>
              <ul>
                {group.items.map((item) => (
                  <li key={item.id}>
                    <a className="docs-nav__link" href={`#${item.id}`}>
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </aside>

        <article className="docs-main">
          <section id="overview" className="docs-section">
            <h2 className="headline">Overview</h2>
            <p>
              Rosetta decodes small, uncompressed, record-style binary formats from 3 to 10 sample files. A language model proposes a layout; ordinary code decides whether the layout is right by parsing every training sample, rebuilding it from the decoded fields and comparing the result byte for byte.
            </p>
            <div className="docs-callout">
              <strong>Exact rebuilding is the entry condition, not the proof.</strong> A description that says “4,096 unknown bytes” also rebuilds perfectly. Rosetta therefore also measures how many bytes are explained and by what evidence.
            </div>
            <p>
              The interface has three linked registers: <strong>Bytes</strong> (hex), <strong>Structure</strong> (fields) and <strong>Meaning</strong> (decoded values). Pointing at a byte, a block or a value lights up the same field in the other two.
            </p>
          </section>

          <section id="quick-start" className="docs-section">
            <h2 className="headline">Quick start</h2>
            <ol className="docs-steps">
              <li>
                <strong>Start.</strong> Open <code>/app</code> and pick one of the three example sets, or drop 3 to 10 files up to 1 MB each. Empty files, oversized files, exact duplicates and wrong counts give a clear message before anything starts.
              </li>
              <li>
                <strong>Prepare.</strong> Review the file list, add known values (a reading, a date, a label) and an optional note. The digest panel shows exactly what will be sent to the model before the run begins.
              </li>
              <li>
                <strong>Workbench.</strong> Watch rounds arrive. Each accepted or rejected step shows its reason, the model that served it, token use and time. The hex view is virtualised and keyboard-usable: arrows move by byte or row, Page Up/Down jump, Home/End go to the ends.
              </li>
              <li>
                <strong>Result.</strong> Read the four figures together, the decoded table, the chart when there is a numeric series, the weak or ambiguous fields, and download CSV or JSON.
              </li>
            </ol>
          </section>

          <section id="examples" className="docs-section">
            <h2 className="headline">Examples</h2>
            <div className="docs-table-wrap">
              <table className="docs-table">
                <thead>
                  <tr>
                    <th scope="col">Example</th>
                    <th scope="col">Kind</th>
                    <th scope="col">What runs</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Galactic SPC spectra</td>
                    <td>Real format</td>
                    <td>
                      Seven real spectrometer files fetched at runtime from their source repository. The handwritten RDL in <code>examples/spc/spc.rdl.json</code> parses and rebuilds all seven exactly.
                    </td>
                  </tr>
                  <tr>
                    <td>Data logger</td>
                    <td>Generated, level 1</td>
                    <td>
                      The live loop: analysers run in a Web Worker, the digest goes to <code>/api/propose</code>, and every patch is parsed and rebuilt in the browser before it is kept.
                    </td>
                  </tr>
                  <tr>
                    <td>Instrument export</td>
                    <td>Generated, level 2</td>
                    <td>A made-up format with a length-prefixed name and a calibration table before the readings, shown with the full mock states.</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p>
              Every PRD 9.4 state can be previewed from Prepare: no progress, likely compressed or encrypted, unrelated files, model unavailable (with a clearly labelled recorded run) and budget used up.
            </p>
          </section>

          <section id="evidence" className="docs-section">
            <h2 className="headline">Evidence levels</h2>
            <div className="docs-table-wrap">
              <table className="docs-table">
                <thead>
                  <tr>
                    <th scope="col">Level</th>
                    <th scope="col">Display</th>
                    <th scope="col">Rule</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><EvidenceChip level="proven" /></td>
                    <td>Green, solid</td>
                    <td>A derived field recalculated correctly in every sample with at least two different values, or a checksum matching in at least two different samples.</td>
                  </tr>
                  <tr>
                    <td><EvidenceChip level="anchored" /></td>
                    <td>Blue, dotted edge</td>
                    <td>A decoded value equals a value the user supplied from outside the file.</td>
                  </tr>
                  <tr>
                    <td><EvidenceChip level="consistent" /></td>
                    <td>Amber, stripes</td>
                    <td>Parses in every sample and passes a plausibility test. Constants and zero padding sit here.</td>
                  </tr>
                  <tr>
                    <td><EvidenceChip level="unexplained" /></td>
                    <td>Red, crosshatch</td>
                    <td>Everything else, including raw unknown bytes and long unanchored runs of small numbers.</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p>
              Colour is never the only signal: every level also has a pattern and a text label. The headline always shows four figures together: rebuilt exactly, held-out result, unexplained percentage and proven-or-anchored percentage.
            </p>
          </section>

          <section id="rules" className="docs-section">
            <h2 className="headline">Rules against cheating</h2>
            <ol className="docs-list">
              <li>A raw <code>bytes</code> field is always E0, even when its length is known. It is shown as “located, not decoded”.</li>
              <li>A run of more than 16 plain <code>u8</code> values with no anchor and no relation is E0.</li>
              <li>A derived relation with the same value in every sample is E1. It might be a coincidence.</li>
              <li>Descriptions may not branch on a specific sample or file size.</li>
              <li>Constants longer than 16 bytes are E0 unless they are readable text.</li>
              <li>When two types fit equally well, such as one <code>u32</code> or two <code>u16</code>, the field is marked ambiguous and both readings are listed.</li>
            </ol>
          </section>

          <section id="held-out" className="docs-section">
            <h2 className="headline">Held-out test</h2>
            <p>
              With four or more samples, the last sample is held back. It is never shown to the model or the analysers during the search and is opened only when the search ends. Passing means it parses, rebuilds exactly and has no more unexplained bytes than the training average plus 5 percentage points. With three samples there is no held-out test, and the report says so.
            </p>
            <p>
              The word <strong>decoded</strong> is used only when unexplained is 0 percent and the held-out test passes. Otherwise the wording is <strong>partly decoded</strong>.
            </p>
          </section>

          <section id="rdl" className="docs-section">
            <h2 className="headline">RDL nodes</h2>
            <p>
              Rosetta uses its own small JSON description language, RDL, internally and exports data from it. Expressions are integer literals or references to earlier fields; there is no <code>eval</code> and no code generation inside the app.
            </p>
            <div className="docs-table-wrap">
              <table className="docs-table">
                <thead>
                  <tr>
                    <th scope="col">Node</th>
                    <th scope="col">Purpose</th>
                  </tr>
                </thead>
                <tbody>
                  {RDL_NODES.map(([name, purpose]) => (
                    <tr key={name}>
                      <td><code>{name}</code></td>
                      <td>{purpose}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <pre className="doc-pre"><code>{`{
  "rdl": 1,
  "endian": "le",
  "root": {
    "type": "struct",
    "fields": [
      { "name": "magic", "type": "const", "hex": "544C4F47" },
      { "name": "count", "type": "int", "bits": 16,
        "derived": { "countOf": "readings" } },
      { "name": "readings", "type": "array", "count": "count",
        "item": { "type": "struct", "fields": [
          { "name": "time", "type": "time", "bits": 32, "epoch": "unix-s" },
          { "name": "temperature", "type": "int", "bits": 16,
            "signed": true, "scale": 0.01, "unit": "°C" }
        ] } }
    ]
  }
}`}</code></pre>
          </section>

          <section id="derived" className="docs-section">
            <h2 className="headline">Derived fields</h2>
            <p>
              An integer may carry a <code>derived</code> relation: <code>lengthOf</code>, <code>countOf</code>, <code>offsetOf</code> or <code>fileSize</code>, with an optional integer <code>add</code>. The writer recalculates these values from the decoded data and writes the result; the stored value is never copied. If the file's stored value does not match the calculation, the parse fails with a derived-mismatch counterexample.
            </p>
            <p>
              Shared exponent scaling uses <code>{'"scaleExp": { "field": "exponent", "bias": -32 }'}</code>, meaning <code>value = raw × 2^(exponent + bias)</code>. The raw integer is still what gets written back.
            </p>
          </section>

          <section id="exactness" className="docs-section">
            <h2 className="headline">Exactness details</h2>
            <ul className="docs-list">
              <li>Scaled values keep the raw integer; the scaled number is for display only.</li>
              <li>Floats keep their raw bits, so NaN payloads and negative zero survive a rebuild.</li>
              <li>64-bit integers use <code>BigInt</code>.</li>
              <li>Text that does not decode cleanly fails the parse. It is never replaced with a replacement character.</li>
              <li>Padding that contains a non-zero byte fails the parse.</li>
              <li>A switch value with no matching case fails with a clear error.</li>
              <li>Trailing bytes left after the description ends fail the parse.</li>
            </ul>
          </section>

          <section id="analysers" className="docs-section">
            <h2 className="headline">Analysers</h2>
            <p>
              Plain code runs before the first model call and after every accepted round. The analysers run in a Web Worker so the page stays responsive. Every finding has an id, a kind, a short text description and an optional byte range and confidence.
            </p>
            <div className="docs-table-wrap">
              <table className="docs-table">
                <thead>
                  <tr>
                    <th scope="col">Analyser</th>
                    <th scope="col">Finds</th>
                  </tr>
                </thead>
                <tbody>
                  {ANALYSERS.map(([name, finds]) => (
                    <tr key={name}>
                      <td>{name}</td>
                      <td>{finds}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section id="loop" className="docs-section">
            <h2 className="headline">Proposal loop</h2>
            <ol className="docs-steps">
              <li>Start with one unknown block named <code>body</code>.</li>
              <li>Build a digest: findings, current description, short hex excerpts, anchors, previous failures and the note.</li>
              <li>Ask the model for up to three alternative patches. Invalid output gets one repair attempt.</li>
              <li>Validate each patch against the schema and apply it to the description.</li>
              <li>Parse and rebuild every training sample. Any mismatch rejects the patch and produces a counterexample: sample, offset, expected bytes, actual bytes and field.</li>
              <li>Score survivors and keep the best one if the score rises by at least 0.001.</li>
              <li>Stop when nothing is unexplained, after 12 rounds, after 3 rounds without progress, when the model is unavailable or when the user stops the run.</li>
              <li>Run the held-out test, then show the result.</li>
            </ol>
            <pre className="doc-pre"><code>{`score = average byte points over the training samples
        − 0.002 × number of nodes

byte points: E0 = 0, E1 = 1, E2 = 2, E3 = 3`}</code></pre>
            <p>
              Stopping keeps the best description so far. A rejected round never replaces it.
            </p>
          </section>

          <section id="api" className="docs-section">
            <h2 className="headline">POST /api/propose</h2>
            <p>
              The server is a single stateless Vercel function. It validates the digest with zod and calls Fireworks Nexus Auto (model <code>auto</code>) with <code>FIREWORKS_API_KEY</code>. If Nexus cannot answer (unreachable, 5xx, rate limited or allowance used up) and <code>ANTHROPIC_API_KEY</code> is set, the same request goes to the Anthropic Messages API as a backup (model from <code>ANTHROPIC_MODEL</code>, default <code>claude-sonnet-5-5</code>). The <code>model</code> field names whichever model answered. It asks for JSON patches and allows one repair attempt. It does not log excerpts, notes, prompts or the API key.
            </p>
            <h3 className="docs-subhead">Request</h3>
            <ul className="docs-list">
              <li><code>runId</code> — string, up to 100 characters.</li>
              <li><code>round</code> — integer from 1 to 12.</li>
              <li><code>mode</code> — <code>structure</code> or <code>naming</code>. In naming mode only rename ops are accepted.</li>
              <li><code>description</code> — the current RDL object.</li>
              <li><code>findings</code> — at most 40 analyser findings.</li>
              <li><code>excerpts</code> — at most 16 excerpts and 4,096 bytes in total.</li>
              <li><code>anchors</code> — at most 20 known values with optional hits.</li>
              <li><code>failures</code> — at most 5 counterexamples.</li>
              <li><code>note</code> — optional, at most 500 characters.</li>
            </ul>
            <h3 className="docs-subhead">Response</h3>
            <ul className="docs-list">
              <li><code>patches</code> — 1 to 3 patches, each with <code>ops</code>, <code>reason</code> and <code>findings</code>. Ops are <code>replace</code>, <code>split</code>, <code>retype</code>, <code>rename</code> or <code>setDerived</code>.</li>
              <li><code>model</code> — the model that served the call, as reported by the API.</li>
              <li><code>usage</code> — input and output token counts.</li>
              <li><code>ms</code> — time spent on the server.</li>
            </ul>
            <h3 className="docs-subhead">Errors</h3>
            <p>
              Errors are <code>invalid_request</code> (400), <code>rate_limited</code> (429, 40 requests per 10 minutes per visitor address, best effort), <code>budget_exhausted</code> (402), <code>model_unavailable</code> (502/503) and <code>bad_model_output</code> (422). Each carries a message written for users. The loop treats bad model output as a rejected round with feedback; an unavailable model stops the run and offers the recorded run of the example.
            </p>
          </section>

          <section id="exports" className="docs-section">
            <h2 className="headline">Exports</h2>
            <p>
              <strong>CSV</strong> comes from the decoded record table, with a header row that names units where present. Cells that begin with <code>=</code>, <code>+</code>, <code>-</code> or <code>@</code> are neutralised, except plain numbers. <strong>JSON</strong> carries the format tag <code>rosetta-run</code>, the four figures, the full RDL description, score, node count and every sample's fields with evidence and reasons.
            </p>
            <p>
              A Kaitai <code>.ksy</code> export is planned for P1. The Kaitai compiler is GPL-3.0-or-later and is never shipped in the bundle.
            </p>
          </section>

          <section id="limits" className="docs-section">
            <h2 className="headline">Limits and non-goals</h2>
            <ul className="docs-list">
              <li>Files up to 1 MB each; 3 to 10 samples per run.</li>
              <li>Hard engine limits: 100,000 array items, nesting depth 8 and 2 seconds per parse.</li>
              <li>Encrypted files and copy protection are out of scope. Rosetta never tries to bypass them.</li>
              <li>Compressed payloads are marked at their border and left unexplained.</li>
              <li>Executables, firmware and network captures are out of scope.</li>
              <li>Files stay in the browser; there are no accounts, saved projects or teams.</li>
            </ul>
          </section>

          <section id="development" className="docs-section">
            <h2 className="headline">Development</h2>
            <pre className="doc-pre"><code>{`npm install
npm run dev        # Vite dev server
npm run typecheck  # TypeScript
npm test           # vitest: engine, SPC rebuild, loop, analysers
npm run build      # production bundle

# Live level 1 benchmark against a deployed function
PROPOSE_URL=https://rosetta-lake.vercel.app/api/propose npm run bench:level1`}</code></pre>
            <p>
              The engine lives in <code>src/engine/</code> with no runtime dependencies. Analysers are in <code>src/analyse/</code>, the loop in <code>src/loop/</code>, the UI in <code>src/app/</code>, landing sections in <code>src/landing/</code> and exports in <code>src/export/</code>. The server function is <code>api/propose.ts</code>. CI runs typecheck, tests and build on every pull request and push to <code>main</code>.
            </p>
            <p>
              The SPC sample files are downloaded at runtime and in tests from their source repository (GPL-3.0) and cached under <code>tests/.cache/</code>; they are not committed. Set <code>FIREWORKS_API_KEY</code> in Vercel's environment for deployments and never commit it.
            </p>
          </section>

          <section id="privacy" className="docs-section">
            <h2 className="headline">Privacy and cost</h2>
            <p>
              Original files never leave the browser. Up to 4 KB of hex excerpts per round, with findings, field names and the user's note, are sent to the model. The server stores nothing. The digest goes to Fireworks Nexus Auto: the key in <code>FIREWORKS_API_KEY</code> is a Nexus Pro key from the buildathon pass, and app calls on it draw on the same Nexus Pro allowance as the coding agent. Fireworks has not approved this use. Only when Nexus cannot answer and <code>ANTHROPIC_API_KEY</code> is set does the digest go to Anthropic, billed to that Anthropic account. Either way, the rate limit and output cap stay in place.
            </p>
            <p>
              See the <a className="link" href="/privacy">Privacy page</a> and <a className="link" href="/terms">Terms of Service</a> for the full plain-language text.
            </p>
          </section>
        </article>

        <aside className="docs-aside" aria-label="Quick reference">
          <div className="aside-card">
            <p className="eyebrow">Evidence key</p>
            <ul className="aside-evidence">
              <li><EvidenceChip level="proven" /><span>Recalculated or checksum, confirmed across samples.</span></li>
              <li><EvidenceChip level="anchored" /><span>Matches a value you supplied.</span></li>
              <li><EvidenceChip level="consistent" /><span>Parses cleanly, not independently confirmed.</span></li>
              <li><EvidenceChip level="unexplained" /><span>Located, not decoded.</span></li>
            </ul>
          </div>
          <div className="aside-card">
            <p className="eyebrow">Loop constants</p>
            <dl className="aside-facts">
              <div><dt>Max rounds</dt><dd>12</dd></div>
              <div><dt>Stop after</dt><dd>3 rounds without progress</dd></div>
              <div><dt>Minimum gain</dt><dd>0.001</dd></div>
              <div><dt>Node penalty</dt><dd>0.002 per node</dd></div>
              <div><dt>Excerpt cap</dt><dd>4 KB per round</dd></div>
              <div><dt>Held-out margin</dt><dd>+5 percentage points</dd></div>
            </dl>
          </div>
          <div className="aside-card">
            <p className="eyebrow">Engine limits</p>
            <dl className="aside-facts">
              <div><dt>File size</dt><dd>1 MB</dd></div>
              <div><dt>Array items</dt><dd>100,000</dd></div>
              <div><dt>Nesting</dt><dd>depth 8</dd></div>
              <div><dt>Parse time</dt><dd>2 seconds</dd></div>
            </dl>
          </div>
          <div className="aside-card">
            <p className="eyebrow">Elsewhere</p>
            <ul className="aside-links">
              <li><a className="link" href="/app">Open the workbench</a></li>
              <li><a className="link" href="/design">Design system</a></li>
              <li><a className="link" href="/privacy">Privacy</a></li>
              <li><a className="link" href="/terms">Terms of Service</a></li>
              <li><a className="link" href="https://github.com/Dominion116/rosetta">Source on GitHub</a></li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
