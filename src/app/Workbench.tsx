import { useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "../hooks/motion";
import { formatBytes, type MockField, type MockRun } from "../mock";
import { evidenceByKey } from "../data/site";
import { CheckIcon, CrossIcon } from "../components/Icons";
import { EvidenceChip } from "./EvidenceChip";
import { HexView } from "./HexView";

const RECORD_LABELS: Record<string, string> = {
  time: "Time (UTC)",
  temperature: "Temperature",
  humidity: "Humidity",
  x: "X",
  y: "Y",
};

function heldOutLabel(status: MockRun["heldOut"]): string {
  if (status === "none") return "not used";
  return status;
}

function prettyRecordName(name: string): string {
  const tail = name.split(".").pop() ?? name;
  return RECORD_LABELS[tail] ?? tail;
}

function rangeLabel(field: MockField): string {
  const start = field.start.toString(16).toUpperCase().padStart(4, "0");
  const end = (field.start + field.length - 1).toString(16).toUpperCase().padStart(4, "0");
  return `0x${start}–0x${end}`;
}

export function Workbench({
  run,
  live = false,
  onStopLive,
  onBackPrepare,
  onViewResult,
  onLoadRecorded,
  onRemoveUnrelated,
}: {
  run: MockRun;
  live?: boolean;
  onStopLive?: () => void;
  onBackPrepare: () => void;
  onViewResult: () => void;
  onLoadRecorded: () => void;
  onRemoveUnrelated: (fileId: string) => void;
}) {
  const reduced = useReducedMotion();
  const rounds = run.rounds;
  const training = run.files.filter((f) => !f.heldOut).length;

  const [revealed, setRevealed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selectedId, setSelectedId] = useState(run.files[0]?.id ?? "");
  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);
  const wasLive = useRef(false);

  const runKey = `${run.exampleId}|${run.state}|${run.recorded ? "r" : "n"}|${rounds.length}|${run.files.map((f) => f.id).join(",")}`;

  useEffect(() => {
    if (live) {
      wasLive.current = true;
      setRevealed(rounds.length);
      setPlaying(false);
      return;
    }
    if (wasLive.current) {
      // The live loop just finished: show the final state immediately, not a replay.
      wasLive.current = false;
      setRevealed(rounds.length);
      setPlaying(false);
      return;
    }
    if (reduced || run.state === "model-unavailable") {
      setRevealed(rounds.length);
      setPlaying(false);
      return;
    }
    setRevealed(0);
    setPlaying(rounds.length > 0 && (run.state === "normal" || run.state === "budget"));
  }, [runKey, reduced, rounds.length, run.state, live]);

  useEffect(() => {
    if (!playing) return;
    if (revealed >= rounds.length) {
      setPlaying(false);
      return;
    }
    const id = window.setTimeout(() => setRevealed((r) => r + 1), 900);
    return () => window.clearTimeout(id);
  }, [playing, revealed, rounds.length]);

  useEffect(() => {
    if (!run.files.some((f) => f.id === selectedId)) {
      setSelectedId(run.files[0]?.id ?? "");
      setActiveFieldId(null);
    }
  }, [run.files, selectedId]);

  const file = run.files.find((f) => f.id === selectedId) ?? run.files[0];
  const activeField = file?.fields.find((f) => f.id === activeFieldId) ?? null;
  const activeLevel = activeField ? evidenceByKey(activeField.evidence) : null;

  const complete = revealed >= rounds.length && rounds.length > 0 && run.heldOut === "passed";
  const lastAccepted = useMemo(
    () =>
      [...rounds.slice(0, revealed)]
        .reverse()
        .find((r) => r.after)?.after ?? null,
    [rounds, revealed],
  );

  const figures = useMemo(() => {
    if (complete) {
      return {
        rebuilt: run.rebuilt,
        total: run.total,
        heldOut: run.heldOut,
        unexplainedPct: run.unexplainedPct,
        strongPct: run.strongPct,
      };
    }
    if (revealed === 0) {
      if (run.state === "model-unavailable" || run.state === "no-progress" || run.exampleId === "custom") {
        return { rebuilt: run.rebuilt, total: run.total, heldOut: run.heldOut, unexplainedPct: run.unexplainedPct, strongPct: run.strongPct };
      }
      return { rebuilt: training, total: training, heldOut: "waiting" as const, unexplainedPct: 100, strongPct: 0 };
    }
    if (lastAccepted) {
      return { rebuilt: lastAccepted.rebuilt, total: training, heldOut: "waiting" as const, unexplainedPct: lastAccepted.unexplainedPct, strongPct: lastAccepted.strongPct };
    }
    return { rebuilt: training, total: training, heldOut: "waiting" as const, unexplainedPct: 100, strongPct: 0 };
  }, [complete, lastAccepted, revealed, run, training]);

  const stoppedEarly = !live && !playing && revealed < rounds.length && rounds.length > 0 && run.state !== "model-unavailable";

  const headerFields = file ? file.fields.filter((f) => f.record === undefined && f.type !== "pad") : [];
  const recordFields = file ? file.fields.filter((f) => f.record !== undefined) : [];
  const recordColumns = recordFields.filter((f) => f.record === 0);
  const recordCount = recordFields.reduce((max, f) => Math.max(max, (f.record ?? 0) + 1), 0);
  const showRunTable = file !== undefined && recordFields.length === 0 && run.table.columns.length > 0 && run.files[0]?.id === file.id;

  return (
    <div className="app-workbench">
      <div className="wb-top container">
        <button type="button" className="btn btn--ghost btn--sm app-back" onClick={onBackPrepare}>
          ← Back to prepare
        </button>
        <div className="wb-title-row">
          <div>
            <p className="eyebrow">
              Workbench · {run.kind}
              {run.engine === "real" && <span className="badge">Engine output</span>}
              {live && <span className="badge">Live loop</span>}
              {run.recorded && <span className="badge badge--recorded">Recorded run</span>}
            </p>
            <h1 className="headline wb-title">{run.title}</h1>
            {run.engine === "real" && (
              <p className="muted wb-engine-note">
                {run.exampleId === "spc"
                  ? "Fields, evidence levels and figures come from the RDL engine parsing the real SPC files."
                  : "Analysers run in a Web Worker, a language model proposes patches, and the RDL engine parses and rebuilds every training file before a patch is kept."}
              </p>
            )}
          </div>
          <div className="wb-controls">
            {(playing || live) && (
              <button type="button" className="btn btn--secondary btn--sm" onClick={live ? onStopLive : () => setPlaying(false)}>
                Stop
              </button>
            )}
            {stoppedEarly && (
              <>
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => setPlaying(true)}>
                  Resume
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setRevealed(rounds.length)}>
                  Run to end
                </button>
              </>
            )}
            <button type="button" className="btn btn--primary btn--sm" onClick={onViewResult}>
              {complete ? "View result" : "View result so far"}
            </button>
          </div>
        </div>

        <div className="wb-figures tnum" role="status" aria-live="polite">
          <div className="wb-figure">
            <span className="wb-figure__label">Rebuilt exactly</span>
            <strong>
              {figures.rebuilt} / {figures.total}
            </strong>
          </div>
          <div className="wb-figure">
            <span className="wb-figure__label">Held-out file</span>
            <strong>{heldOutLabel(figures.heldOut)}</strong>
          </div>
          <div className="wb-figure">
            <span className="wb-figure__label">Unexplained</span>
            <strong>{figures.unexplainedPct}%</strong>
          </div>
          <div className="wb-figure">
            <span className="wb-figure__label">Proven or anchored</span>
            <strong>{figures.strongPct}%</strong>
          </div>
        </div>
      </div>

      {run.state === "no-progress" && (
        <div className="state-banner container" role="status">
          <div className="state-banner__body">
            <h2 className="state-banner__title">No progress yet</h2>
            <p>
              {run.exampleId === "custom"
                ? "The analysis engine is not connected in this preview. In Phase C the analysers run here on your files."
                : "Nothing has been accepted yet. The analysers found regions, but no layout survived the rebuild check."}
            </p>
            <p className="muted">
              What was tried: {rounds.length ? rounds.map((r) => r.what).join("; ") : "nothing yet"}. What would help most: add one value you remember from a file, or one more sample from the same instrument.
            </p>
          </div>
        </div>
      )}

      {run.state === "compressed" && (
        <div className="state-banner container" role="status">
          <div className="state-banner__body">
            <h2 className="state-banner__title">Likely compressed or encrypted</h2>
            <p>Bytes 0x0200–0x02FF have high entropy and a compression signature. Rosetta marks the border and stops there; it does not try to decompress unknown payloads.</p>
          </div>
        </div>
      )}

      {run.state === "unrelated" && run.unrelated && (
        <div className="state-banner container" role="status">
          <div className="state-banner__body">
            <h2 className="state-banner__title">Files look unrelated</h2>
            <p>{run.unrelated.note}</p>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => onRemoveUnrelated(run.unrelated?.fileId ?? "")}>
              Remove {run.files.find((f) => f.id === run.unrelated?.fileId)?.name ?? "the file"} and continue
            </button>
          </div>
        </div>
      )}

      {run.state === "model-unavailable" && (
        <div className="state-banner container" role="status">
          <div className="state-banner__body">
            <h2 className="state-banner__title">Model unavailable</h2>
            <p>The analysers still work. The model could not be reached, so no proposals were made. You can open the recorded run of this example, clearly labelled Recorded run.</p>
            {run.exampleId !== "custom" ? (
              <button type="button" className="btn btn--primary btn--sm" onClick={onLoadRecorded}>
                Open recorded run
              </button>
            ) : (
              <p className="muted">No recorded run exists for custom files.</p>
            )}
          </div>
        </div>
      )}

      {run.state === "budget" && (
        <div className="state-banner container" role="status">
          <div className="state-banner__body">
            <h2 className="state-banner__title">Budget used up</h2>
            <p>The best result so far is kept, and exports are still available. The run stopped after {rounds.length} rounds.</p>
            <button type="button" className="btn btn--primary btn--sm" onClick={onViewResult}>
              View the best result so far
            </button>
          </div>
        </div>
      )}

      <div className="wb-layout container">
        <aside className="wb-files" aria-label="Files">
          <p className="eyebrow wb-files__title">Files · {run.files.length}</p>
          <ul className="wb-files__list">
            {run.files.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  className="wb-file"
                  data-selected={f.id === selectedId}
                  aria-pressed={f.id === selectedId}
                  onClick={() => {
                    setSelectedId(f.id);
                    setActiveFieldId(null);
                  }}
                >
                  <span className="mono wb-file__name">{f.name}</span>
                  <span className="wb-file__meta mono tnum">
                    {formatBytes(f.bytes.length)}
                    {f.heldOut && <span className="badge badge--held">Held-out</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="muted wb-files__note">Held-out files are never sent to the model.</p>
        </aside>

        <div className="wb-main">
          {file && (
            <section className="bench bench--app" aria-label={`${file.name} in three registers`}>
              <div className="register">
                <div className="register__head">
                  <p className="register__label eyebrow">Bytes</p>
                  <p className="muted register__hint mono">{file.name}</p>
                </div>
                <HexView file={file} activeFieldId={activeFieldId} onActiveField={setActiveFieldId} />
              </div>

              <div className="register">
                <div className="register__head">
                  <p className="register__label eyebrow">Structure</p>
                  <p className="muted register__hint">{file.fields.length} fields</p>
                </div>
                <ul className="structure structure--app">
                  {file.fields.map((f) => {
                    const level = evidenceByKey(f.evidence);
                    return (
                      <li key={f.id} style={{ flexGrow: f.length }}>
                        <button
                          type="button"
                          className={`structure__block ev pat ev--${f.evidence}`}
                          data-active={activeFieldId === f.id}
                          aria-label={`${f.name}, ${f.type}, ${f.length} bytes, ${level.code} ${level.name}`}
                          onPointerEnter={() => setActiveFieldId(f.id)}
                          onFocus={() => setActiveFieldId(f.id)}
                          onClick={() => setActiveFieldId(f.id)}
                        >
                          <span className="structure__name">{f.name.replace(/^readings\[(\d)\]\./, "[$1].")}</span>
                          <span className="structure__type mono">
                            {f.length} B · {level.code}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="register">
                <div className="register__head">
                  <p className="register__label eyebrow">Meaning</p>
                  <p className="muted register__hint">Linked to bytes and structure</p>
                </div>
                <div className="meaning meaning--app">
                  <dl className="meaning__header meaning__header--app">
                    {headerFields.map((f) => (
                      <div
                        key={f.id}
                        className="meaning__pair"
                        data-active={activeFieldId === f.id}
                        onPointerEnter={() => setActiveFieldId(f.id)}
                        onClick={() => setActiveFieldId(f.id)}
                      >
                        <dt>{f.name}</dt>
                        <dd className="tnum">{f.value}</dd>
                      </div>
                    ))}
                  </dl>
                  {recordFields.length > 0 ? (
                    <div className="meaning__scroll">
                      <table className="meaning__table tnum">
                        <caption className="sr-only">{file.name} decoded records</caption>
                        <thead>
                          <tr>
                            {recordColumns.map((f) => (
                              <th key={f.id} scope="col">
                                {prettyRecordName(f.name)}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {Array.from({ length: recordCount }, (_, r) => (
                            <tr key={r}>
                              {recordColumns.map((col) => {
                                const cell = file.fields.find((f) => f.record === r && f.name.endsWith(col.name.split(".").pop() ?? ""));
                                if (!cell) return <td key={col.id}>…</td>;
                                return (
                                  <td
                                    key={cell.id}
                                    data-active={activeFieldId === cell.id}
                                    onPointerEnter={() => setActiveFieldId(cell.id)}
                                    onClick={() => setActiveFieldId(cell.id)}
                                  >
                                    {cell.value}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : showRunTable ? (
                    <div className="meaning__scroll">
                      <table className="meaning__table tnum">
                        <caption className="sr-only">Decoded values for {file.name}</caption>
                        <thead>
                          <tr>
                            {run.table.columns.map((c) => (
                              <th key={c.key} scope="col">
                                <span className="meaning__th">
                                  {c.label}
                                  <EvidenceChip level={c.evidence} codeOnly />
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
                  ) : (
                    <p className="meaning__empty">Select {run.files[0]?.name} to see the decoded table.</p>
                  )}
                </div>
              </div>

              <p className="bench__detail" aria-live="polite">
                {activeField && activeLevel ? (
                  <>
                    <span className="mono">{activeField.name}</span>
                    <span className="muted mono">{activeField.type}</span>
                    <span className="muted mono tnum">{rangeLabel(activeField)}</span>
                    <EvidenceChip level={activeField.evidence} />
                    <span>{activeField.why}</span>
                    {activeField.ambiguous && <span className="badge">Ambiguous: {activeField.ambiguous}</span>}
                  </>
                ) : (
                  <span className="muted">Point at a byte, a block or a value. Tab to the hex view and use the arrow keys.</span>
                )}
              </p>
            </section>
          )}

          <div className="wb-legend" aria-label="Evidence levels">
            <EvidenceChip level="proven" />
            <EvidenceChip level="anchored" />
            <EvidenceChip level="consistent" />
            <EvidenceChip level="unexplained" />
          </div>
        </div>

        <section className="wb-rounds" aria-labelledby="rounds-title">
          <div className="wb-rounds__head">
            <h2 id="rounds-title" className="panel__title">
              Rounds
            </h2>
            <span className="mono muted tnum">
              {revealed} / {rounds.length}
            </span>
          </div>
          {rounds.length === 0 ? (
            <p className="muted wb-rounds__empty">
              {run.state === "model-unavailable"
                ? "No proposals: the model is unavailable. The analysers found 6 regions and 1 checksum candidate."
                : "No rounds yet."}
            </p>
          ) : (
            <ol className="rounds-list">
              {rounds.slice(0, revealed).map((r) => (
                <li key={r.n} className="round" data-verdict={r.verdict}>
                  <div className="round__top">
                    <span className="round__n mono">Round {r.n}</span>
                    <span className={`round__verdict round__verdict--${r.verdict}`}>
                      {r.verdict === "accepted" ? <CheckIcon size={13} /> : <CrossIcon size={13} />}
                      {r.verdict === "accepted" ? "Accepted" : "Rejected"}
                    </span>
                  </div>
                  <p className="round__what">{r.what}</p>
                  <p className="round__result mono tnum">{r.result}</p>
                  <p className="round__reason muted">{r.reason}</p>
                  {r.failure && (
                    <p className="round__failure mono">
                      {r.failure.file} · 0x{r.failure.offset.toString(16).toUpperCase().padStart(4, "0")} · expected {r.failure.expected} · actual {r.failure.actual} · {r.failure.field}
                    </p>
                  )}
                  <p className="round__trail mono muted">
                    {r.model} · {r.inputTokens.toLocaleString("en-US")} in · {r.outputTokens.toLocaleString("en-US")} out · {r.ms.toLocaleString("en-US")} ms
                  </p>
                </li>
              ))}
              {((playing && revealed < rounds.length) || (live && !complete)) && (
                <li className="round round--pending" aria-live="polite">
                  <span className="mono muted round__pending">
                    <span className="spinner" aria-hidden="true" />
                    Round {rounds.length + 1} is being proposed and checked…
                  </span>
                </li>
              )}
            </ol>
          )}
          {stoppedEarly && <p className="muted wb-rounds__stopped">Stopped. The best description so far is kept.</p>}
        </section>
      </div>
    </div>
  );
}
