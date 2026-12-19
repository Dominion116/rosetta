import { useCallback, useEffect, useRef, useState } from "react";
import { buildCustomRun, exampleById, type MockRun, type RunState } from "../mock";
import { buildSpcRealRun } from "../mock/spcReal";
import { LOGGER_DEFAULT_ANCHOR, LOGGER_DEFAULT_NOTE, prepareLoggerRun } from "../mock/loggerLive";
import { loggerSampleFiles } from "../mock/examples";
import type { Anchor } from "../engine";
import { runLoop } from "../loop/controller";
import { proposeViaApi } from "../loop/client";
import { runAnalysersInWorker } from "../analyse/workerRunner";
import { buildRunFromLoop, mapLoopRound, mergeAnalysisIntoRun } from "../loop/toRun";
import { Prepare } from "./Prepare";
import { Result } from "./Result";
import { Start } from "./Start";
import { Workbench } from "./Workbench";
import type { KnownValue, PickedFile } from "./types";

type Screen = "start" | "prepare" | "workbench" | "result";

const SPC_DEFAULT_KNOWN: KnownValue[] = [{ id: "kv-init-0", value: "15820", file: 0, label: "First wavenumber" }];
const LOGGER_DEFAULT_KNOWN: KnownValue[] = [
  { id: "kv-init-0", value: LOGGER_DEFAULT_ANCHOR.value, file: LOGGER_DEFAULT_ANCHOR.sample, label: LOGGER_DEFAULT_ANCHOR.label ?? "" },
];

function toAnchors(known: KnownValue[]): Anchor[] {
  return known.map((k) => ({ sample: k.file, value: k.value, label: k.label || undefined }));
}

export function AppFlow() {
  const [screen, setScreen] = useState<Screen>("start");
  const [exampleId, setExampleId] = useState<string | null>(null);
  const [customFiles, setCustomFiles] = useState<PickedFile[]>([]);
  const [known, setKnown] = useState<KnownValue[]>([]);
  const [note, setNote] = useState("");
  const [previewState, setPreviewState] = useState<RunState>("normal");
  const [preparedRun, setPreparedRun] = useState<MockRun | null>(null);
  const [run, setRun] = useState<MockRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const liveAbort = useRef<AbortController | null>(null);

  const go = useCallback((next: Screen) => {
    setScreen(next);
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, []);

  const cancelLive = useCallback(() => {
    if (liveAbort.current) {
      liveAbort.current.abort();
      liveAbort.current = null;
    }
    setLive(false);
  }, []);

  useEffect(() => () => cancelLive(), [cancelLive]);

  const chooseExample = useCallback(
    async (id: string) => {
      const example = exampleById(id);
      if (!example) return;
      cancelLive();
      setBusy(true);
      setLoadError(null);
      setExampleId(id);
      setCustomFiles([]);
      setRun(null);
      try {
        let base: MockRun;
        let initialKnown: KnownValue[];
        if (id === "spc") {
          initialKnown = SPC_DEFAULT_KNOWN;
          base = await buildSpcRealRun({ state: "normal", anchors: toAnchors(initialKnown) });
        } else if (id === "logger") {
          initialKnown = LOGGER_DEFAULT_KNOWN;
          base = await prepareLoggerRun(toAnchors(initialKnown), LOGGER_DEFAULT_NOTE);
        } else {
          base = example.build("normal");
          initialKnown = base.digest.anchors.map((a, i) => ({
            id: `kv-init-${i}`,
            value: a.value,
            file: a.sample,
            label: a.label ?? "",
          }));
        }
        setKnown(initialKnown);
        setNote(base.note);
        setPreviewState("normal");
        setPreparedRun(base);
        go("prepare");
      } catch (error) {
        setPreparedRun(null);
        setLoadError(error instanceof Error ? error.message : "Could not load the example files.");
        go("prepare");
      } finally {
        setBusy(false);
      }
    },
    [cancelLive, go],
  );

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("example");
    if (id && exampleById(id)) void chooseExample(id);
  }, [chooseExample]);

  const chooseFiles = (files: PickedFile[]) => {
    cancelLive();
    setExampleId(null);
    setCustomFiles(files);
    setKnown([]);
    setNote("");
    setPreviewState("normal");
    setRun(null);
    setLoadError(null);
    setPreparedRun(buildCustomRun(files, ""));
    go("prepare");
  };

  const startLiveLogger = async (noteText: string, anchors: Anchor[]) => {
    const files = loggerSampleFiles();
    const displayNote = noteText.trim() || LOGGER_DEFAULT_NOTE;
    let initial: MockRun;
    try {
      initial = await prepareLoggerRun(anchors, displayNote);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not start the run.");
      return;
    }
    const controller = new AbortController();
    liveAbort.current = controller;
    const digest = initial.digest;
    setRun(initial);
    setLive(true);
    go("workbench");

    void runLoop({
      files,
      anchors,
      note: noteText.trim() || undefined,
      runId: `logger-${Date.now()}`,
      propose: (request) => proposeViaApi(request, { signal: controller.signal, timeoutMs: 75_000 }),
      analysers: runAnalysersInWorkerSafe,
      signal: controller.signal,
      onRound: (round) => {
        const mapped = mapLoopRound(round);
        setRun((prev) =>
          prev
            ? {
                ...prev,
                rounds: [...prev.rounds, mapped],
                ...(round.after ? { unexplainedPct: round.after.unexplainedPct, strongPct: round.after.strongPct } : {}),
              }
            : prev,
        );
      },
      onAnalysis: (analysis) => {
        setRun((prev) => (prev ? mergeAnalysisIntoRun(prev, analysis, files) : prev));
      },
    })
      .then((result) => {
        if (liveAbort.current !== controller) return;
        const finalRun = buildRunFromLoop({
          result,
          files,
          title: "Data logger",
          kind: "Generated, level 1",
          exampleId: "logger",
          note: displayNote,
          digest,
          anchors,
        });
        setRun(finalRun);
        setPreparedRun(finalRun);
        setLive(false);
        liveAbort.current = null;
      })
      .catch((error) => {
        if (liveAbort.current !== controller) return;
        setLive(false);
        liveAbort.current = null;
        setLoadError(error instanceof Error ? error.message : "The run failed.");
      });
  };

  const runAnalysersInWorkerSafe = async (files: { name: string; bytes: Uint8Array }[], anchors: Anchor[]) =>
    runAnalysersInWorker(files, anchors);

  const startRun = async () => {
    cancelLive();
    setBusy(true);
    setLoadError(null);
    try {
      const anchors = toAnchors(known);
      const example = exampleId ? exampleById(exampleId) : undefined;
      if (example?.id === "logger" && previewState === "normal") {
        await startLiveLogger(note, anchors);
        return;
      }
      let next: MockRun;
      if (example?.id === "spc") {
        next = await buildSpcRealRun({ state: previewState, anchors, note: note.trim() || undefined });
      } else if (example) {
        const base = example.build(previewState);
        next = {
          ...base,
          note: note.trim() || base.note,
          digest: { ...base.digest, anchors },
        };
      } else {
        const base = buildCustomRun(customFiles, note.trim());
        next = { ...base, digest: { ...base.digest, anchors } };
      }
      setRun(next);
      setPreparedRun(next);
      go("workbench");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "The run could not start.");
    } finally {
      setBusy(false);
    }
  };

  const loadRecorded = async () => {
    cancelLive();
    const example = exampleId ? exampleById(exampleId) : undefined;
    if (!example) return;
    const anchors = toAnchors(known);
    if (example.id === "spc") {
      setBusy(true);
      try {
        const recorded = await buildSpcRealRun({ state: "normal", anchors, note: note.trim() || undefined, recorded: true });
        setRun(recorded);
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : "Could not load the recorded run.");
      } finally {
        setBusy(false);
      }
      return;
    }
    const base = example.build("normal");
    setRun({
      ...base,
      recorded: true,
      note: note.trim() || base.note,
      digest: { ...base.digest, anchors },
    });
  };

  const removeUnrelated = (fileId: string) => {
    if (exampleId === "spc" && run) {
      const files = run.files.filter((f) => f.id !== fileId);
      const heldOutId = run.heldOutId === fileId ? null : run.heldOutId;
      setRun({
        ...run,
        files,
        heldOutId,
        heldOut: heldOutId ? run.heldOut : "none",
        total: files.length,
        rebuilt: files.length,
        unrelated: undefined,
        state: "normal",
      });
      return;
    }
    const example = exampleId ? exampleById(exampleId) : undefined;
    if (!example) return;
    const base = example.build("normal");
    const files = base.files.filter((f) => f.id !== fileId);
    const heldOutId = base.heldOutId === fileId ? null : base.heldOutId;
    setRun({
      ...base,
      files,
      heldOutId,
      heldOut: heldOutId ? "passed" : "none",
      total: files.length,
      rebuilt: files.length,
      note: note.trim() || base.note,
      digest: {
        ...base.digest,
        anchors: toAnchors(known),
      },
    });
  };

  const restart = () => {
    cancelLive();
    setExampleId(null);
    setCustomFiles([]);
    setKnown([]);
    setNote("");
    setPreviewState("normal");
    setRun(null);
    setPreparedRun(null);
    setLoadError(null);
    go("start");
    if (window.location.search) window.history.replaceState(null, "", "/app");
  };

  if (screen === "prepare") {
    const example = exampleId ? exampleById(exampleId) ?? null : null;
    return (
      <Prepare
        example={example}
        baseRun={preparedRun}
        busy={busy}
        error={loadError}
        onRetry={() => {
          if (exampleId) void chooseExample(exampleId);
        }}
        customFiles={customFiles}
        known={known}
        onKnown={setKnown}
        note={note}
        onNote={setNote}
        previewState={previewState}
        onPreviewState={setPreviewState}
        onStart={() => void startRun()}
        onBack={() => {
          cancelLive();
          go("start");
        }}
      />
    );
  }

  if (screen === "workbench" && run) {
    return (
      <Workbench
        run={run}
        live={live}
        onStopLive={() => liveAbort.current?.abort()}
        onBackPrepare={() => {
          cancelLive();
          go("prepare");
        }}
        onViewResult={() => go("result")}
        onLoadRecorded={() => void loadRecorded()}
        onRemoveUnrelated={removeUnrelated}
      />
    );
  }

  if (screen === "result" && run) {
    return <Result run={run} onRestart={restart} onBackWorkbench={() => go("workbench")} />;
  }

  return <Start busy={busy} onExample={(id) => void chooseExample(id)} onFiles={chooseFiles} />;
}
