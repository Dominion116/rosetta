import { describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateBenchmarkFormats } from "./formats";
import { evaluateBaselineRdl, evaluateLoopResult, type RunMetrics } from "./evaluate";
import { buildBaselineRdl } from "../src/loop/baseline";
import { runLoop, type LoopRound } from "../src/loop/controller";
import { proposeViaApi } from "../src/loop/client";
import { runAnalysersSync } from "../src/analyse";

const endpoint = process.env.PROPOSE_URL;

describe.skipIf(!endpoint)("PRD 13.2 benchmark", () => {
  it(
    "runs generated formats with analysers only and with Nexus Auto",
    async () => {
      const formats = generateBenchmarkFormats();
      const results: {
        id: string;
        level: number;
        baseline: RunMetrics;
        auto: RunMetrics;
        rounds: LoopRound[];
        rdl: unknown;
      }[] = [];

      for (const format of formats) {
        const training = format.files.slice(0, -1);
        const anchors = [];
        const findings = runAnalysersSync(training, anchors);
        const startedBaseline = Date.now();
        const baselineRdl = buildBaselineRdl(training, anchors, findings);
        const baseline = evaluateBaselineRdl(baselineRdl, format, anchors, Date.now() - startedBaseline);

        const startedAuto = Date.now();
        const result = await runLoop({
          files: format.files,
          note: "Generated format. No hints about the layout.",
          propose: (request) => proposeViaApi(request, { endpoint, timeoutMs: 75_000 }),
          maxRounds: 12,
          onRound: (round) => {
            console.log(
              `  [${format.id}] round ${round.n} ${round.verdict}: ${round.what} · ${round.result} · model=${round.model} · ${round.inputTokens}+${round.outputTokens} tok · ${round.ms} ms`,
            );
          },
        });
        const auto = evaluateLoopResult(result, format, Date.now() - startedAuto);

        console.log(
          `${format.id} | analysers: decoded=${baseline.decoded} borders=${baseline.bordersCorrect} unexplained=${baseline.unexplainedPct}% | nexus: decoded=${auto.decoded} borders=${auto.bordersCorrect} unexplained=${auto.unexplainedPct}% rounds=${auto.rounds} stopped=${auto.stopped} models=${auto.models.join(",")}`,
        );
        results.push({ id: format.id, level: format.level, baseline, auto, rounds: result.rounds, rdl: result.rdl });
      }

      const dir = join(process.cwd(), "bench", "results");
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, "latest.json"),
        JSON.stringify(
          {
            ranAt: new Date().toISOString(),
            endpoint,
            settings: { formats: formats.length, samplesPerFormat: 5, heldOut: 1, maxRounds: 12, maxNoProgress: 3 },
            results,
          },
          null,
          2,
        ),
      );

      for (const r of results) {
        expect(r.auto.trainingInvariant).toBe(true);
      }
      expect(results).toHaveLength(6);
    },
    900_000,
  );
});
