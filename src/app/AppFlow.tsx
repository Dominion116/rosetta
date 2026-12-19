import { useCallback, useEffect, useState } from "react";
import { buildCustomRun, exampleById, type MockRun, type RunState } from "../mock";
import { Prepare } from "./Prepare";
import { Result } from "./Result";
import { Start } from "./Start";
import { Workbench } from "./Workbench";
import type { KnownValue, PickedFile } from "./types";

type Screen = "start" | "prepare" | "workbench" | "result";

export function AppFlow() {
  const [screen, setScreen] = useState<Screen>("start");
  const [exampleId, setExampleId] = useState<string | null>(null);
  const [customFiles, setCustomFiles] = useState<PickedFile[]>([]);
  const [known, setKnown] = useState<KnownValue[]>([]);
  const [note, setNote] = useState("");
  const [previewState, setPreviewState] = useState<RunState>("normal");
  const [run, setRun] = useState<MockRun | null>(null);

  const go = useCallback((next: Screen) => {
    setScreen(next);
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, []);

  const chooseExample = useCallback(
    (id: string) => {
      const example = exampleById(id);
      if (!example) return;
      const base = example.build("normal");
      setExampleId(id);
      setCustomFiles([]);
      setKnown(
        base.digest.anchors.map((a, i) => ({
          id: `kv-init-${i}`,
          value: a.value,
          file: a.sample,
          label: a.label ?? "",
        })),
      );
      setNote(base.note);
      setPreviewState("normal");
      setRun(null);
      go("prepare");
    },
    [go],
  );

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("example");
    if (id && exampleById(id)) chooseExample(id);
  }, [chooseExample]);

  const chooseFiles = (files: PickedFile[]) => {
    setExampleId(null);
    setCustomFiles(files);
    setKnown([]);
    setNote("");
    setPreviewState("normal");
    setRun(null);
    go("prepare");
  };

  const startRun = () => {
    const example = exampleId ? exampleById(exampleId) : undefined;
    const anchors = known.map((k) => ({ sample: k.file, value: k.value, label: k.label || undefined, hits: [] as number[] }));
    let next: MockRun;
    if (example) {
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
    go("workbench");
  };

  const loadRecorded = () => {
    const example = exampleId ? exampleById(exampleId) : undefined;
    if (!example) return;
    const base = example.build("normal");
    setRun({
      ...base,
      recorded: true,
      note: note.trim() || base.note,
      digest: {
        ...base.digest,
        anchors: known.map((k) => ({ sample: k.file, value: k.value, label: k.label || undefined, hits: [] })),
      },
    });
  };

  const removeUnrelated = (fileId: string) => {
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
        anchors: known.map((k) => ({ sample: k.file, value: k.value, label: k.label || undefined, hits: [] })),
      },
    });
  };

  const restart = () => {
    setExampleId(null);
    setCustomFiles([]);
    setKnown([]);
    setNote("");
    setPreviewState("normal");
    setRun(null);
    go("start");
    if (window.location.search) window.history.replaceState(null, "", "/app");
  };

  if (screen === "prepare") {
    const example = exampleId ? exampleById(exampleId) ?? null : null;
    return (
      <Prepare
        example={example}
        customFiles={customFiles}
        known={known}
        onKnown={setKnown}
        note={note}
        onNote={setNote}
        previewState={previewState}
        onPreviewState={setPreviewState}
        onStart={startRun}
        onBack={() => go("start")}
      />
    );
  }

  if (screen === "workbench" && run) {
    return (
      <Workbench
        run={run}
        onBackPrepare={() => go("prepare")}
        onViewResult={() => go("result")}
        onLoadRecorded={loadRecorded}
        onRemoveUnrelated={removeUnrelated}
      />
    );
  }

  if (screen === "result" && run) {
    return <Result run={run} onRestart={restart} onBackWorkbench={() => go("workbench")} />;
  }

  return <Start onExample={chooseExample} onFiles={chooseFiles} />;
}
