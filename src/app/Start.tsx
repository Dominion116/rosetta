import { useRef, useState, type DragEvent } from "react";
import { EXAMPLES, formatBytes } from "../mock";
import { ArrowRight } from "../components/Icons";
import type { PickedFile } from "./types";

const MAX_FILES = 10;
const MIN_FILES = 3;
const MAX_BYTES = 1024 * 1024;

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function Start({
  busy,
  onExample,
  onFiles,
}: {
  busy: boolean;
  onExample: (id: string) => void;
  onFiles: (files: PickedFile[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);

  const handleList = async (list: FileList | File[]) => {
    setChecking(true);
    const incoming = Array.from(list);
    const problems: string[] = [];
    const usable: PickedFile[] = [];

    for (const file of incoming) {
      if (file.size === 0) {
        problems.push(`${file.name} is empty.`);
        continue;
      }
      if (file.size > MAX_BYTES) {
        problems.push(`${file.name} is ${formatBytes(file.size)}, over the 1 MB limit.`);
        continue;
      }
      usable.push({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    }

    const unique: PickedFile[] = [];
    for (const file of usable) {
      if (unique.some((u) => u.name === file.name && sameBytes(u.bytes, file.bytes))) {
        problems.push(`${file.name} is an exact duplicate of another file.`);
      } else {
        unique.push(file);
      }
    }

    if (unique.length < MIN_FILES) {
      problems.push(`Add at least ${MIN_FILES} files. ${unique.length === 0 ? "None were usable." : `Only ${unique.length} ${unique.length === 1 ? "was" : "were"} usable.`}`);
    }
    if (unique.length > MAX_FILES) {
      problems.push(`Add at most ${MAX_FILES} files. You picked ${unique.length}.`);
    }

    setMessages(problems);
    setChecking(false);
    if (problems.length === 0) onFiles(unique);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) void handleList(e.dataTransfer.files);
  };

  return (
    <div className="app-start">
      <section className="app-hero container" aria-labelledby="start-title">
        <p className="eyebrow">The workbench</p>
        <h1 id="start-title" className="display-md app-hero__title">
          Drop in files nobody can open. Watch Rosetta prove every byte.
        </h1>
        <p className="lede app-hero__lede">
          Bring 3 to 10 files in an unknown binary format. A language model proposes the layout; plain code rebuilds each file byte for byte to check it.
        </p>

        <div
          className="dropzone"
          data-dragging={dragging}
          data-invalid={messages.length > 0}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <div className="dropzone__icon" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
            </svg>
          </div>
          <p className="dropzone__title">Drop 3 to 10 files here</p>
          <p className="muted dropzone__hint">Up to 1 MB each. Exact duplicates, empty files and oversized files are caught before anything starts.</p>
          <button type="button" className="btn btn--secondary" onClick={() => inputRef.current?.click()} disabled={checking}>
            {checking && <span className="spinner" aria-hidden="true" />}
            {checking ? "Checking files…" : "Choose files"}
          </button>
          <input
            ref={inputRef}
            type="file"
            multiple
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              if (e.target.files?.length) void handleList(e.target.files);
              e.target.value = "";
            }}
          />
          {messages.length > 0 && (
            <ul className="dropzone__errors" role="alert">
              {messages.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
        </div>
        <p className="app-privacy">
          Your files stay in your browser. Up to 4 KB of hex excerpts per round, with the findings, field names and your note, are sent to the model. Nothing else leaves this page.
        </p>
      </section>

      <section className="container app-examples" aria-labelledby="examples-pick-title">
        <div className="app-section-head">
          <h2 id="examples-pick-title" className="headline">
            Or start from an example
          </h2>
          <p className="muted">
            {busy ? "Loading the example files…" : "Three sets with a full run ready to step through. Two are formats made up for the benchmark, so no model has seen them."}
          </p>
        </div>
        <ul className="examples">
          {EXAMPLES.map((ex) => (
            <li key={ex.id}>
              <a
                className="example example--link"
                href={`/app?example=${ex.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  onExample(ex.id);
                }}
              >
                <div className="example__top">
                  <span className="badge">{ex.kind}</span>
                  <span className="mono tnum muted example__files">{ex.filesLabel}</span>
                </div>
                <h3 className="example__name">{ex.name}</h3>
                <p className="example__note">{ex.note}</p>
                <div className="example__bar" aria-hidden="true">
                  {ex.bar.map(([ev, w], i) => (
                    <span key={i} className={`ev pat ev--${ev}`} style={{ flexGrow: w }} />
                  ))}
                </div>
                <p className="example__status example__status--go">
                  <span className="status-dot" aria-hidden="true" />
                  Open in the workbench
                  <ArrowRight size={14} className="example__arrow" />
                </p>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
