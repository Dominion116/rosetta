import { runAnalysersSync } from "./analyse/analysers";
import type { Anchor } from "./engine";
import type { Sample } from "./analyse/types";

type Request = { files: Sample[]; anchors: Anchor[] };
type WorkerScope = {
  onmessage: ((event: MessageEvent<Request>) => void) | null;
  postMessage: (message: unknown) => void;
};

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  try {
    const findings = runAnalysersSync(event.data.files, event.data.anchors);
    scope.postMessage({ findings });
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : "Analysers failed." });
  }
};
