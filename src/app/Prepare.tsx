import { useState, type FormEvent } from "react";
import { formatBytes, hexBytes, type MockExample, type MockRun, type RunState } from "../mock";
import type { KnownValue, PickedFile } from "./types";
import { EvidenceChip } from "./EvidenceChip";
import { CloseIcon } from "../components/Icons";

const STATE_OPTIONS: { value: RunState; label: string }[] = [
  { value: "normal", label: "Normal run" },
  { value: "no-progress", label: "No progress" },
  { value: "compressed", label: "Likely compressed or encrypted" },
  { value: "unrelated", label: "Files look unrelated" },
  { value: "model-unavailable", label: "Model unavailable" },
  { value: "budget", label: "Budget used up" },
];

export function Prepare({
  example,
  baseRun,
  busy,
  error,
  onRetry,
  customFiles,
  known,
  onKnown,
  note,
  onNote,
  previewState,
  onPreviewState,
  onStart,
  onBack,
}: {
  example: MockExample | null;
  baseRun: MockRun | null;
  busy: boolean;
  error: string | null;
  onRetry: () => void;
  customFiles: PickedFile[];
  known: KnownValue[];
  onKnown: (next: KnownValue[]) => void;
  note: string;
  onNote: (next: string) => void;
  previewState: RunState;
  onPreviewState: (next: RunState) => void;
  onStart: () => void;
  onBack: () => void;
}) {
  const files = baseRun
    ? baseRun.files.map((f) => ({ name: f.name, size: f.bytes.length, heldOut: Boolean(f.heldOut) }))
    : customFiles.map((f) => ({ name: f.name, size: f.bytes.length, heldOut: false }));

  const [value, setValue] = useState("");
  const [fileIndex, setFileIndex] = useState(0);
  const [label, setLabel] = useState("");
  const [knownError, setKnownError] = useState("");

  const addKnown = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) {
      setKnownError("Type a value you know from the files.");
      return;
    }
    setKnownError("");
    onKnown([...known, { id: `kv-${Date.now()}-${known.length}`, value: trimmed, file: fileIndex, label: label.trim() }]);
    setValue("");
    setLabel("");
  };

  const digest = baseRun?.digest ?? {
    findings: [{ id: "f0", kind: "files", text: `${customFiles.length} files added in the browser.` }],
    excerpts: customFiles[0] ? [{ sample: 0, offset: 0, hex: hexBytes(customFiles[0].bytes, 0, Math.min(16, customFiles[0].bytes.length)) }] : [],
    anchors: [],
  };
  const excerptBytes = digest.excerpts.reduce((sum, ex) => sum + ex.hex.replace(/\s/g, "").length / 2, 0);

  if (error) {
    return (
      <div className="app-prepare container">
        <button type="button" className="btn btn--ghost btn--sm app-back" onClick={onBack}>
          ← Back to start
        </button>
        <section className="panel" role="alert">
          <h1 className="headline">Could not load the example</h1>
          <p className="muted">{error}</p>
          <p className="muted">The SPC files are downloaded at runtime from their source repository. Check your connection and try again.</p>
          <div className="export-row">
            <button type="button" className="btn btn--primary" onClick={onRetry} disabled={busy}>
              {busy && <span className="spinner" aria-hidden="true" />}
              {busy ? "Loading…" : "Try again"}
            </button>
            <button type="button" className="btn btn--secondary" onClick={onBack}>
              Back to start
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (!baseRun) {
    return (
      <div className="app-prepare container">
        <button type="button" className="btn btn--ghost btn--sm app-back" onClick={onBack}>
          ← Back to start
        </button>
        <section className="panel loading-panel" role="status" aria-live="polite">
          <span className="spinner spinner--lg" aria-hidden="true" />
          <h1 className="headline">Loading the example files…</h1>
          <p className="muted">Running the analysers and preparing the digest. This can take a moment on a slow connection.</p>
        </section>
      </div>
    );
  }

  return (
    <div className="app-prepare container">
      <button type="button" className="btn btn--ghost btn--sm app-back" onClick={onBack}>
        ← Back to start
      </button>

      <div className="app-head">
        <div>
          <p className="eyebrow">Prepare · {example ? example.kind : "Custom files"}</p>
          <h1 className="display-md app-head__title">{example ? example.name : "Your files"}</h1>
          <p className="muted app-head__sub">
            {example ? example.note : "The analysis engine is not connected in this preview. Your files will appear in the workbench as unexplained bytes."}
          </p>
        </div>
      </div>

      <div className="prepare-grid">
        <div className="prepare-col">
          <section className="panel" aria-labelledby="prepare-files-title">
            <div className="panel__head">
              <h2 id="prepare-files-title" className="panel__title">
                Files
              </h2>
              <span className="mono muted tnum">{files.length} of 10</span>
            </div>
            <ul className="filelist">
              {files.map((f, i) => (
                <li key={f.name} className="filelist__row">
                  <span className="filelist__index mono tnum">{String(i + 1).padStart(2, "0")}</span>
                  <span className="filelist__name mono">{f.name}</span>
                  {f.heldOut && <span className="badge badge--held">Held-out</span>}
                  <span className="mono tnum muted filelist__size">{formatBytes(f.size)}</span>
                </li>
              ))}
            </ul>
            {files.some((f) => f.heldOut) && (
              <p className="panel__note muted">
                One file is kept back until the end. It is never shown to the model or the analysers during the search, and is only opened for the held-out test.
              </p>
            )}
          </section>

          <section className="panel" aria-labelledby="prepare-known-title">
            <div className="panel__head">
              <h2 id="prepare-known-title" className="panel__title">
                Known values
              </h2>
              <span className="muted panel__optional">Optional</span>
            </div>
            <p className="muted panel__note">A reading, a date or a name you remember from the files. Anchors narrow the search fastest.</p>
            {known.length > 0 && (
              <ul className="known-list">
                {known.map((k) => (
                  <li key={k.id} className="known-list__row">
                    <span className="mono known-list__value">{k.value}</span>
                    {k.label && <span className="muted">{k.label}</span>}
                    <span className="badge">File {(files[k.file]?.name ?? "").toString()}</span>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Remove known value ${k.value}`}
                      onClick={() => onKnown(known.filter((x) => x.id !== k.id))}
                    >
                      <CloseIcon size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form className="known-form" onSubmit={addKnown}>
              <label className="field">
                <span className="field__label">Value</span>
                <input
                  id="known-value"
                  className="input mono"
                  value={value}
                  aria-invalid={knownError ? true : undefined}
                  aria-describedby={knownError ? "known-value-error" : undefined}
                  onChange={(e) => {
                    setValue(e.target.value);
                    if (knownError) setKnownError("");
                  }}
                  placeholder="23.41"
                  inputMode="text"
                />
              </label>
              <label className="field">
                <span className="field__label">File</span>
                <select className="input" value={fileIndex} onChange={(e) => setFileIndex(Number(e.target.value))}>
                  {files.map((f, i) => (
                    <option key={f.name} value={i}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field__label">Label</span>
                <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Screen reading" />
              </label>
              <button type="submit" className="btn btn--secondary known-form__add">
                Add value
              </button>
            </form>
            {knownError && (
              <p id="known-value-error" className="field__error" role="alert">
                {knownError}
              </p>
            )}
          </section>

          <section className="panel" aria-labelledby="prepare-note-title">
            <div className="panel__head">
              <h2 id="prepare-note-title" className="panel__title">
                Note
              </h2>
              <span className="mono muted tnum">{note.length} / 500</span>
            </div>
            <label className="field">
              <span className="sr-only">Optional note about where the files came from</span>
              <textarea
                className="input textarea"
                maxLength={500}
                rows={3}
                value={note}
                onChange={(e) => onNote(e.target.value)}
                placeholder="From a 1998 weather logger on a school roof…"
              />
            </label>
          </section>

          {example && (
            <section className="panel panel--demo" aria-labelledby="prepare-state-title">
              <div className="panel__head">
                <h2 id="prepare-state-title" className="panel__title">
                  Preview a state
                </h2>
                <span className="badge">Mock data</span>
              </div>
              <p className="muted panel__note">Every state from PRD 9.4 can be opened here so it can be reviewed without waiting for the real condition.</p>
              <label className="field">
                <span className="field__label">State for this run</span>
                <select className="input" value={previewState} onChange={(e) => onPreviewState(e.target.value as RunState)}>
                  {STATE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            </section>
          )}
        </div>

        <div className="prepare-col">
          <section className="panel panel--digest" aria-labelledby="prepare-digest-title">
            <div className="panel__head">
              <h2 id="prepare-digest-title" className="panel__title">
                What will be sent to the model
              </h2>
              <span className="badge">Round 1</span>
            </div>
            <p className="muted panel__note">
              This is the digest for the first round. Your original files never leave the browser. Up to 4 KB of hex excerpts per round, with findings, field names and your note, are sent to Nexus Auto.
            </p>

            <div className="digest-block">
              <h3 className="digest-block__title eyebrow">Note</h3>
              <p>{note.trim() ? note : <span className="muted">No note added.</span>}</p>
            </div>

            <div className="digest-block">
              <h3 className="digest-block__title eyebrow">Known values</h3>
              {known.length === 0 ? (
                <p className="muted">None yet.</p>
              ) : (
                <ul className="digest-list">
                  {known.map((k) => (
                    <li key={k.id} className="mono">
                      {k.value}
                      {k.label ? ` · ${k.label}` : ""} · file {(files[k.file]?.name ?? "").toString()}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="digest-block">
              <h3 className="digest-block__title eyebrow">Findings · {digest.findings.length}</h3>
              <ul className="digest-list">
                {digest.findings.map((f) => (
                  <li key={f.id}>
                    <span className="mono muted">{f.kind}</span> {f.text}
                  </li>
                ))}
              </ul>
            </div>

            <div className="digest-block">
              <h3 className="digest-block__title eyebrow">
                Hex excerpts · {excerptBytes} of 4,096 bytes
              </h3>
              <ul className="digest-excerpts">
                {digest.excerpts.map((ex, i) => (
                  <li key={i}>
                    <span className="mono muted">
                      {(files[ex.sample]?.name ?? `sample ${ex.sample}`).toString()} · 0x{ex.offset.toString(16).toUpperCase().padStart(4, "0")}
                    </span>
                    <code className="mono digest-hex">{ex.hex}</code>
                  </li>
                ))}
              </ul>
            </div>

            <div className="digest-legend">
              <EvidenceChip level="proven" />
              <EvidenceChip level="anchored" />
              <EvidenceChip level="consistent" />
              <EvidenceChip level="unexplained" />
            </div>
          </section>

          <div className="prepare-actions">
            <button type="button" className="btn btn--primary btn--lg" onClick={onStart} disabled={busy}>
              {busy && <span className="spinner" aria-hidden="true" />}
              {busy ? "Running the engine…" : "Start the run"}
            </button>
            <p className="muted prepare-actions__hint">12 rounds at most. You can stop at any time and keep the best description so far.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
