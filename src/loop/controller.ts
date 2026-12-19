import {
  analyseSamples,
  compareBytes,
  parseFile,
  writeParsed,
  RdlError,
  ParseError,
  type AnalysisResult,
  type Anchor,
  type Rdl,
} from "../engine";
import { runAnalysersSync } from "../analyse/analysers";
import type { Finding, Sample } from "../analyse/types";
import { buildDigest, type Counterexample } from "./digest";
import { applyPatch, describePatchOps } from "./patch";
import type { Patch, ProposeRequest, ProposeResponse } from "./schema";

export type LoopRound = {
  n: number;
  verdict: "accepted" | "rejected";
  what: string;
  result: string;
  reason: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  ms: number;
  after?: { unexplainedPct: number; strongPct: number; rebuilt: number };
  failure?: { file: string; offset: number; expected: string; actual: string; field: string };
};

export type LoopResult = {
  rdl: Rdl;
  rounds: LoopRound[];
  analysis: AnalysisResult;
  trainingAnalysis: AnalysisResult;
  heldOut: { name: string; passed: boolean; rebuilt: boolean; unexplainedPct: number } | null;
  figures: {
    rebuilt: number;
    total: number;
    heldOut: "waiting" | "passed" | "failed" | "none";
    unexplainedPct: number;
    strongPct: number;
  };
  bestScore: number;
  stopped: "solved" | "max_rounds" | "no_progress" | "model_unavailable" | "aborted";
};

export const INITIAL_RDL: Rdl = {
  rdl: 1,
  endian: "le",
  root: {
    type: "struct",
    fields: [{ name: "body", type: "unknown", length: "toEnd" }],
  },
};

export type ProposeFn = (request: ProposeRequest) => Promise<ProposeResponse>;

export async function runLoop(options: {
  files: Sample[];
  anchors?: Anchor[];
  note?: string;
  propose: ProposeFn;
  runId?: string;
  initialRdl?: Rdl;
  analysers?: (files: Sample[], anchors: Anchor[]) => Promise<Finding[]> | Finding[];
  onRound?: (round: LoopRound) => void;
  onAnalysis?: (analysis: AnalysisResult) => void;
  signal?: AbortSignal;
  maxRounds?: number;
  maxNoProgress?: number;
}): Promise<LoopResult> {
  const { files } = options;
  if (files.length === 0) throw new Error("No sample files were given.");
  const runId = options.runId ?? `run-${Date.now()}`;
  const maxRounds = options.maxRounds ?? 12;
  const maxNoProgress = options.maxNoProgress ?? 3;
  const anchors = options.anchors ?? [];
  const hasHeldOut = files.length >= 4;
  const trainingFiles = hasHeldOut ? files.slice(0, -1) : files;
  const heldOutFile = hasHeldOut ? (files[files.length - 1] as Sample) : null;
  // Anchors on the held-out file are never shown to the model or analysers.
  const trainingAnchors = anchors.filter((a) => a.sample < trainingFiles.length);

  let findings: Finding[];
  if (options.analysers) {
    findings = await options.analysers(trainingFiles, trainingAnchors);
  } else {
    findings = runAnalysersSync(trainingFiles, trainingAnchors);
  }

  let currentRdl: Rdl = options.initialRdl ? (JSON.parse(JSON.stringify(options.initialRdl)) as Rdl) : INITIAL_RDL;
  let currentAnalysis = analyseSamples(currentRdl, trainingFiles, trainingAnchors);
  let currentScore = currentAnalysis.score;
  let lastFailures: Counterexample[] = [];
  let noProgress = 0;
  let stopped: LoopResult["stopped"] = "max_rounds";
  const rounds: LoopRound[] = [];

  const evaluatePatch = (
    patch: Patch,
    roundNumber: number,
    response: ProposeResponse,
  ): { accepted: boolean; round: LoopRound; rdl?: Rdl; analysis?: AnalysisResult; failure?: Counterexample } => {
    const previousUnexplained = currentAnalysis.unexplainedPct;
    let candidate: Rdl;
    try {
      candidate = applyPatch(currentRdl, patch);
    } catch (error) {
      const message = error instanceof RdlError || error instanceof ParseError ? error.message : String(error);
      const failure: Counterexample = { sample: trainingFiles[0]?.name ?? "sample 0", offset: 0, expected: "", actual: "", message };
      const round: LoopRound = {
        n: roundNumber,
        verdict: "rejected",
        what: describePatchOps(patch),
        result: "Patch could not be applied",
        reason: `${message} (${patch.reason})`,
        model: response.model,
        inputTokens: response.usage.input,
        outputTokens: response.usage.output,
        ms: response.ms,
        failure: { file: failure.sample, offset: 0, expected: "valid RDL", actual: message.slice(0, 120), field: "description" },
      };
      return { accepted: false, round, failure };
    }

    // Parse and rebuild every training sample before scoring.
    for (const sample of trainingFiles) {
      try {
        const parsed = parseFile(candidate, sample.bytes);
        const rebuilt = writeParsed(parsed);
        const mismatch = compareBytes(sample.bytes, rebuilt);
        if (mismatch) {
          const failure: Counterexample = {
            sample: sample.name,
            offset: mismatch.offset,
            expected: mismatch.expected,
            actual: mismatch.actual,
          };
          const round: LoopRound = {
            n: roundNumber,
            verdict: "rejected",
            what: describePatchOps(patch),
            result: `Differs at 0x${mismatch.offset.toString(16).toUpperCase().padStart(4, "0")} in ${sample.name}`,
            reason: patch.reason,
            model: response.model,
            inputTokens: response.usage.input,
            outputTokens: response.usage.output,
            ms: response.ms,
            failure: { file: sample.name, offset: mismatch.offset, expected: mismatch.expected, actual: mismatch.actual, field: "rebuilt bytes" },
          };
          return { accepted: false, round, failure };
        }
      } catch (error) {
        const pe = error instanceof ParseError ? error : null;
        const message = error instanceof Error ? error.message : String(error);
        const failure: Counterexample = {
          sample: sample.name,
          offset: pe?.offset ?? 0,
          expected: "parse",
          actual: message.slice(0, 160),
          field: pe?.field,
          message,
        };
        const round: LoopRound = {
          n: roundNumber,
          verdict: "rejected",
          what: describePatchOps(patch),
          result: pe?.offset !== undefined ? `Parse failed at 0x${pe.offset.toString(16).toUpperCase().padStart(4, "0")} in ${sample.name}` : `Parse failed in ${sample.name}`,
          reason: `${message} (${patch.reason})`,
          model: response.model,
          inputTokens: response.usage.input,
          outputTokens: response.usage.output,
          ms: response.ms,
          failure: {
            file: sample.name,
            offset: pe?.offset ?? 0,
            expected: pe?.code ?? "valid parse",
            actual: message.slice(0, 120),
            field: pe?.field ?? "description",
          },
        };
        return { accepted: false, round, failure };
      }
    }

    const analysis = analyseSamples(candidate, trainingFiles, trainingAnchors);
    if (analysis.mismatches.length > 0) {
      const m = analysis.mismatches[0]!;
      const failure: Counterexample = { sample: m.sample, offset: m.offset, expected: m.expected, actual: m.actual, field: m.field };
      const round: LoopRound = {
        n: roundNumber,
        verdict: "rejected",
        what: describePatchOps(patch),
        result: `Differs at 0x${m.offset.toString(16).toUpperCase().padStart(4, "0")} in ${m.sample}`,
        reason: patch.reason,
        model: response.model,
        inputTokens: response.usage.input,
        outputTokens: response.usage.output,
        ms: response.ms,
        failure: { file: m.sample, offset: m.offset, expected: m.expected, actual: m.actual, field: m.field ?? "rebuilt bytes" },
      };
      return { accepted: false, round, failure };
    }

    const improvement = analysis.score - currentScore;
    if (improvement < 0.001) {
      const round: LoopRound = {
        n: roundNumber,
        verdict: "rejected",
        what: describePatchOps(patch),
        result: `Score did not rise enough (${improvement.toFixed(4)})`,
        reason: patch.reason,
        model: response.model,
        inputTokens: response.usage.input,
        outputTokens: response.usage.output,
        ms: response.ms,
      };
      return { accepted: false, round };
    }

    const round: LoopRound = {
      n: roundNumber,
      verdict: "accepted",
      what: describePatchOps(patch),
      result: `${previousUnexplained}% → ${analysis.unexplainedPct}% unexplained`,
      reason: patch.reason,
      model: response.model,
      inputTokens: response.usage.input,
      outputTokens: response.usage.output,
      ms: response.ms,
      after: { unexplainedPct: analysis.unexplainedPct, strongPct: analysis.strongPct, rebuilt: trainingFiles.length },
    };
    return { accepted: true, round, rdl: candidate, analysis };
  };

  for (let n = 1; n <= maxRounds; n++) {
    if (options.signal?.aborted) {
      stopped = "aborted";
      break;
    }
    const digest = buildDigest({
      runId,
      round: n,
      mode: "structure",
      description: currentRdl,
      files: trainingFiles,
      findings,
      anchors: trainingAnchors,
      failures: lastFailures,
      note: options.note,
    });

    let response: ProposeResponse;
    try {
      response = await options.propose(digest);
    } catch (error) {
      if (options.signal?.aborted) {
        stopped = "aborted";
        break;
      }
      const message = error instanceof Error ? error.message : String(error);
      const code = (error as { code?: string }).code;
      if (code === "bad_model_output") {
        const round: LoopRound = {
          n,
          verdict: "rejected",
          what: "Model output",
          result: "Reply was not a usable patch",
          reason: message,
          model: "unknown",
          inputTokens: 0,
          outputTokens: 0,
          ms: 0,
        };
        rounds.push(round);
        options.onRound?.(round);
        lastFailures = [
          {
            sample: trainingFiles[0]?.name ?? "sample 0",
            offset: 0,
            expected: "valid patch JSON",
            actual: message.slice(0, 160),
            message,
          },
        ];
        noProgress++;
        if (noProgress >= maxNoProgress) {
          stopped = "no_progress";
          break;
        }
        continue;
      }
      const round: LoopRound = {
        n,
        verdict: "rejected",
        what: "Model call",
        result: "Model unavailable",
        reason: message,
        model: "unavailable",
        inputTokens: 0,
        outputTokens: 0,
        ms: 0,
      };
      rounds.push(round);
      options.onRound?.(round);
      stopped = "model_unavailable";
      break;
    }

    const evaluations = response.patches.map((patch) => evaluatePatch(patch, n, response));
    const accepted = evaluations
      .filter((e) => e.accepted && e.rdl && e.analysis)
      .sort((a, b) => (b.analysis?.score ?? 0) - (a.analysis?.score ?? 0))[0];
    const chosen = accepted ?? evaluations[0];
    if (!chosen) {
      stopped = "no_progress";
      break;
    }
    const round = chosen.round;
    rounds.push(round);
    options.onRound?.(round);

    if (accepted && accepted.rdl && accepted.analysis) {
      currentRdl = accepted.rdl;
      currentAnalysis = accepted.analysis;
      currentScore = accepted.analysis.score;
      lastFailures = [];
      noProgress = 0;
      options.onAnalysis?.(currentAnalysis);
      if (currentAnalysis.unexplainedPct === 0) {
        stopped = "solved";
        break;
      }
    } else {
      const failures = evaluations.map((e) => e.failure).filter((f): f is Counterexample => Boolean(f));
      if (failures.length > 0) lastFailures = failures.slice(0, 5);
      else {
        // Keep the rejected patch reason visible as feedback on the next round.
        lastFailures = [
          {
            sample: trainingFiles[0]?.name ?? "sample 0",
            offset: 0,
            expected: "higher score",
            actual: round.result,
            message: `${round.what}: ${round.result}. ${round.reason}`,
          },
        ];
      }
      noProgress++;
      if (noProgress >= maxNoProgress) {
        stopped = "no_progress";
        break;
      }
    }
  }

  // Held-out test: never shown to the model or analysers during the search.
  let heldOut: LoopResult["heldOut"] = null;
  let finalAnalysis: AnalysisResult;
  let figures: LoopResult["figures"];

  if (heldOutFile && stopped === "model_unavailable") {
    finalAnalysis = currentAnalysis;
    figures = {
      rebuilt: trainingFiles.length,
      total: files.length,
      heldOut: "waiting",
      unexplainedPct: currentAnalysis.unexplainedPct,
      strongPct: currentAnalysis.strongPct,
    };
  } else if (heldOutFile) {
    let rebuilt = false;
    try {
      const parsed = parseFile(currentRdl, heldOutFile.bytes);
      rebuilt = compareBytes(heldOutFile.bytes, writeParsed(parsed)) === null;
    } catch {
      rebuilt = false;
    }
    const allFiles = [...trainingFiles, heldOutFile];
    const allAnalysis = analyseSamples(currentRdl, allFiles, anchors);
    const heldSample = allAnalysis.samples[allFiles.length - 1];
    let heldUnexplained = 100;
    if (heldSample) {
      let total = 0;
      let unexplained = 0;
      for (const field of heldSample.fields) {
        total += field.length;
        if (field.evidence === "unexplained") unexplained += field.length;
      }
      heldUnexplained = total ? Math.round((unexplained / total) * 1000) / 10 : 100;
    }
    const passed = rebuilt && heldUnexplained <= currentAnalysis.unexplainedPct + 5;
    heldOut = { name: heldOutFile.name, passed, rebuilt, unexplainedPct: heldUnexplained };
    finalAnalysis = passed ? allAnalysis : currentAnalysis;
    figures = {
      rebuilt: trainingFiles.length + (passed ? 1 : 0),
      total: files.length,
      heldOut: passed ? "passed" : "failed",
      unexplainedPct: passed ? allAnalysis.unexplainedPct : currentAnalysis.unexplainedPct,
      strongPct: passed ? allAnalysis.strongPct : currentAnalysis.strongPct,
    };
  } else {
    finalAnalysis = currentAnalysis;
    figures = {
      rebuilt: trainingFiles.length,
      total: trainingFiles.length,
      heldOut: "none",
      unexplainedPct: currentAnalysis.unexplainedPct,
      strongPct: currentAnalysis.strongPct,
    };
  }

  return {
    rdl: currentRdl,
    rounds,
    analysis: finalAnalysis,
    trainingAnalysis: currentAnalysis,
    heldOut,
    figures,
    bestScore: currentScore,
    stopped,
  };
}
