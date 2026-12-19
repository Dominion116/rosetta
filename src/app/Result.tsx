import { Chart } from "./Chart";
import { EvidenceChip } from "./EvidenceChip";
import type { MockRun } from "../mock";

function heldOutText(status: MockRun["heldOut"]): string {
  if (status === "none") return "not used";
  if (status === "passed") return "passed";
  if (status === "failed") return "failed";
  return "waiting";
}

function download(filename: string, type: string, text: string): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Result({
  run,
  onRestart,
  onBackWorkbench,
}: {
  run: MockRun;
  onRestart: () => void;
  onBackWorkbench: () => void;
}) {
  const decoded = run.unexplainedPct === 0 && run.heldOut === "passed";
  const wording = decoded ? "Decoded and proven" : "Partly decoded";
  const baseName = run.exampleId === "custom" ? "rosetta-run" : run.exampleId;

  return (
    <div className="app-result container">
      <button type="button" className="btn btn--ghost btn--sm app-back" onClick={onBackWorkbench}>
        ← Back to workbench
      </button>

      <header className="result-head">
        <p className="eyebrow">
          Result · {run.kind}
          {run.engine === "real" && <span className="badge">Engine output</span>}
          {run.recorded && <span className="badge badge--recorded">Recorded run</span>}
        </p>
        <h1 className="display-md result-title">{run.title}</h1>
        <p className="result-wording">
          <strong>{wording}.</strong>{" "}
          {decoded
            ? "Every training file and the held-out file rebuilt exactly, with nothing left unexplained."
            : run.unexplainedPct > 0
              ? "Some bytes are still unexplained. The wording stays honest: this is not fully decoded."
              : "The held-out test has not passed yet, so this is not called decoded."}
        </p>
      </header>

      {run.state === "budget" && (
        <div className="state-banner state-banner--inline" role="status">
          <div className="state-banner__body">
            <h2 className="state-banner__title">Budget used up</h2>
            <p>This is the best result so far. Exports are still available.</p>
          </div>
        </div>
      )}

      {run.state === "compressed" && (
        <div className="state-banner state-banner--inline" role="status">
          <div className="state-banner__body">
            <h2 className="state-banner__title">Likely compressed or encrypted</h2>
            <p>Bytes 0x0200–0x02FF are left unexplained. Rosetta stops at that border.</p>
          </div>
        </div>
      )}

      <div className="figures" role="group" aria-label="Four result figures">
        <div className="figure">
          <span className="figure__label">Rebuilt exactly</span>
          <strong className="figure__value tnum">
            {run.rebuilt} / {run.total}
          </strong>
        </div>
        <div className="figure">
          <span className="figure__label">Held-out file</span>
          <strong className="figure__value">{heldOutText(run.heldOut)}</strong>
        </div>
        <div className="figure">
          <span className="figure__label">Unexplained</span>
          <strong className="figure__value tnum">{run.unexplainedPct}%</strong>
        </div>
        <div className="figure">
          <span className="figure__label">Proven or anchored</span>
          <strong className="figure__value tnum">{run.strongPct}%</strong>
        </div>
      </div>

      <div className="result-grid">
        <section className="panel result-table-panel" aria-labelledby="result-table-title">
          <div className="panel__head">
            <h2 id="result-table-title" className="panel__title">
              Decoded table
            </h2>
            <span className="mono muted tnum">
              {run.table.rows.length} {run.table.rows.length === 1 ? "row" : "rows"}
            </span>
          </div>
          {run.table.columns.length === 0 ? (
            <p className="muted">No decoded columns yet. Nothing has been accepted.</p>
          ) : (
            <div className="result-table-wrap">
              <table className="result-table tnum">
                <thead>
                  <tr>
                    {run.table.columns.map((c) => (
                      <th key={c.key} scope="col">
                        <span className="result-th">
                          <span>{c.label}</span>
                          {c.unit && <span className="muted mono">{c.unit}</span>}
                          <EvidenceChip level={c.evidence} />
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {run.table.rows.map((row, i) => (
                    <tr key={i}>
                      {run.table.columns.map((c) => (
                        <td key={c.key}>{row[c.key]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="result-side">
          {run.chart && (
            <section className="panel" aria-labelledby="result-chart-title">
              <div className="panel__head">
                <h2 id="result-chart-title" className="panel__title">
                  Chart
                </h2>
              </div>
              <Chart chart={run.chart} />
            </section>
          )}

          <section className="panel" aria-labelledby="result-open-title">
            <div className="panel__head">
              <h2 id="result-open-title" className="panel__title">
                Weak or ambiguous fields
              </h2>
              <span className="mono muted tnum">{run.open.length}</span>
            </div>
            {run.open.length === 0 ? (
              <p className="muted">Nothing left open.</p>
            ) : (
              <ul className="open-list">
                {run.open.map((item) => (
                  <li key={`${item.range}-${item.what}`} className="open-list__row">
                    <div className="open-list__top">
                      <span className="mono tnum">{item.range}</span>
                      <EvidenceChip level={item.evidence} />
                      {item.ambiguous && <span className="badge">Ambiguous</span>}
                    </div>
                    <p className="muted">{item.what}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <section className="panel result-exports" aria-labelledby="result-exports-title">
        <div className="panel__head">
          <h2 id="result-exports-title" className="panel__title">
            Take it with you
          </h2>
        </div>
        <p className="muted panel__note">Every export carries its evidence, so anyone can see how each value was read and how sure Rosetta is.</p>
        <div className="export-row">
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => download(`${baseName}-rosetta.csv`.replace("rosetta-rosetta", "rosetta"), "text/csv;charset=utf-8", run.exports.csv)}
            disabled={run.table.columns.length === 0}
          >
            Download CSV
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => download(`${baseName}-rosetta.json`, "application/json", run.exports.json)}
          >
            Download JSON
          </button>
          <button type="button" className="btn btn--secondary" aria-disabled="true" title="Planned for later (P1)">
            Kaitai .ksy · planned
          </button>
        </div>
        <p className="muted result-exports__note">
          CSV neutralises cells that begin with =, +, − or @, except plain numbers. The .ksy export moves to P1 under the compressed plan.
        </p>
      </section>

      <div className="result-actions">
        <button type="button" className="btn btn--primary btn--lg" onClick={onRestart}>
          Run another example
        </button>
        <button type="button" className="btn btn--secondary btn--lg" onClick={onBackWorkbench}>
          Back to workbench
        </button>
      </div>
    </div>
  );
}
