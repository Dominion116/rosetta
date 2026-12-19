import { runAnalysersInWorker } from "../analyse/workerRunner";
import type { Anchor } from "../engine";
import { INITIAL_RDL } from "../loop/controller";
import { buildDigest } from "../loop/digest";
import { buildInitialLiveRun, digestPreviewFromFindings } from "../loop/toRun";
import type { MockRun } from "./types";
import { loggerSampleFiles } from "./examples";

export const LOGGER_DEFAULT_NOTE = "From a weather logger on a school roof.";
export const LOGGER_DEFAULT_ANCHOR: Anchor = { sample: 0, value: "23.41", label: "Screen reading (°C)" };

/** Prepare the live generated level 1 run: run the analysers in a worker and build the real digest. */
export async function prepareLoggerRun(anchors: Anchor[], note: string): Promise<MockRun> {
  const files = loggerSampleFiles();
  const training = files.length >= 4 ? files.slice(0, -1) : files;
  const trainingAnchors = anchors.filter((a) => a.sample < training.length);
  const findings = await runAnalysersInWorker(training, trainingAnchors);
  const request = buildDigest({
    runId: "preview",
    round: 1,
    mode: "structure",
    description: INITIAL_RDL,
    files: training,
    findings,
    anchors: trainingAnchors,
    failures: [],
    note: note.trim() || undefined,
  });
  const digest = digestPreviewFromFindings(files, findings, trainingAnchors);
  // Keep the same findings and excerpts the model will see in round 1.
  digest.findings = request.findings.map((f) => ({
    id: String(f.id ?? ""),
    kind: String(f.kind ?? ""),
    text: String(f.text ?? ""),
  }));
  return buildInitialLiveRun({
    files,
    title: "Data logger",
    kind: "Generated, level 1",
    note: note.trim() || LOGGER_DEFAULT_NOTE,
    digest,
    exampleId: "logger",
  });
}
