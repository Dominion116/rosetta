import type { Anchor } from "../engine";
import { runAnalysersSync } from "./analysers";
import type { Finding, Sample } from "./types";

/** Runs the analysers in a Web Worker when available, falling back to the main thread. */
export function runAnalysersInWorker(files: Sample[], anchors: Anchor[]): Promise<Finding[]> {
  if (typeof Worker === "undefined") return Promise.resolve(runAnalysersSync(files, anchors));
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("../worker.ts", import.meta.url), { type: "module" });
    } catch {
      resolve(runAnalysersSync(files, anchors));
      return;
    }
    let settled = false;
    const finish = (findings: Finding[]) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      resolve(findings);
    };
    worker.onmessage = (event: MessageEvent<{ findings?: Finding[]; error?: string }>) => {
      if (event.data.findings) finish(event.data.findings);
      else finish(runAnalysersSync(files, anchors));
    };
    worker.onerror = () => finish(runAnalysersSync(files, anchors));
    worker.postMessage({ files: files.map((f) => ({ name: f.name, bytes: f.bytes })), anchors });
  });
}
