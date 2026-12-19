import { describe, expect, it } from "vitest";
import { generateLevel1 } from "./generators";
import { borderSignature } from "./check";
import { runLoop, type LoopRound } from "../src/loop/controller";
import { proposeViaApi } from "../src/loop/client";

const endpoint = process.env.PROPOSE_URL;

describe.skipIf(!endpoint)("benchmark: generated level 1 through Nexus Auto", () => {
  it(
    "decodes a generated level 1 format without help and passes the held-out test",
    async () => {
      const format = generateLevel1(7, 5);
      const rounds: LoopRound[] = [];
      const result = await runLoop({
        files: format.files,
        note: "Generated level 1 format. No hints about the layout.",
        propose: (request) => proposeViaApi(request, { endpoint, timeoutMs: 60_000 }),
        maxRounds: 6,
        onRound: (round) => {
          rounds.push(round);
          console.log(
            `Round ${round.n} ${round.verdict}: ${round.what} · ${round.result} · model=${round.model} · ${round.inputTokens}+${round.outputTokens} tokens · ${round.ms} ms`,
          );
        },
      });

      console.log("Stopped:", result.stopped, "RDL:", JSON.stringify(result.rdl));
      console.log("Rounds:", JSON.stringify(rounds, null, 2));
      console.log("Figures:", JSON.stringify(result.figures), "heldOut:", JSON.stringify(result.heldOut));

      expect(result.heldOut?.passed).toBe(true);
      expect(result.figures.rebuilt).toBe(5);
      expect(result.figures.total).toBe(5);
      expect(result.figures.unexplainedPct).toBe(0);
      expect(borderSignature(result.rdl)).toEqual(format.borders);
    },
    300_000,
  );
});
