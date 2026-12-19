# Rosetta: handover for the coding agent

Read this file first, then `prd.md`. The PRD holds the full design. This file holds the decisions made after it was written, the working rules and the current state. Where they disagree, this file wins.

## What this is

Rosetta is an entry for the **Fireworks Ultra-fast Buildathon**: Indie track, Open + closed model option.

You give it 3 to 10 files in an unknown binary format. It works out the layout and proves every byte by taking each file apart, rebuilding it and comparing the result byte for byte. A language model, through Fireworks Nexus Auto, proposes the structure. Ordinary code decides whether the proposal is right.

The project has nothing to do with Tamga or any other folder in `mynuclearcode`, so keep its files here.

## State on 19 December 2026

- **Live:** https://rosetta-lake.vercel.app (landing `/`, workbench `/app`, docs `/docs`, design `/design`, privacy `/privacy`, terms `/terms`). The Vercel URL is set as the repository website. The GitHub repository `Dominion116/rosetta` is still private; it must be made public in phase E before submitting.
- **Done:** Phase A setup, Phase B UI, Phase C engine and Phase D loop. The Nexus connection was confirmed on 19 December: `nexus claude status` shows connection on and model `auto`; `nexus claude usage` lists session `80ab4c60`, served by `deepseek-v4p1-flash-1214-ultrafast`.
- **Also done:** Byte Monogram logo across favicon, nav, footer and README; docs, privacy and terms pages; launch checklist (custom 404, per-route meta title/description, OG image, favicon set, robots.txt, sitemap.xml, hero CTA above the fold, sticky mobile CTA, loading and form error states); MIT `LICENSE`; README with SPC credit and AI assistance section; best-effort per-visitor rate limit on `/api/propose` (40 requests per 10 minutes); git history secret scan (0 matches).
- **Benchmark (PRD 13.2), 19 Dec:** 6 generated formats (2 per level), 5 files each with one held out, each run with analysers only and with Nexus Auto. Latest rerun (17:12 UTC): analysers only decoded both level 1 formats; Nexus Auto decoded both level 1 formats and `level2a-21` (3 of 6), with 0 proven-wrong fields; neither decoded level 3. An earlier run decoded `level2b-31` too, so results vary by run. Results and failures are in README and `bench/results/latest.json`.
- **SPC sample files:** fetched at runtime and in tests from `rohanisaac/spc` (GPL-3.0), not committed. This settles open question 1.
- **Still to do (Phase E):** full 12-format test benchmark if time allows, video with a human speaker (including “My favorite feature about Fireworks Nexus is…”), redacted Nexus dashboard screenshot, make the repository public, submit. Aim Sunday 20 December 18:00 UTC; submissions close Monday 21 December 07:59 UTC. The 20 December 06:00 UTC checkpoint is met: a level 1 format is decoded alone, and level 2 also decoded in the benchmark.

## Compressed plan

Stop after each phase, report what was built, what was checked and what is left, and wait for the owner before starting the next.

**Owner decision, 18 Dec: all UI work comes first.** The UI is built against a typed mock run (`src/mock/`) that has the same shape the engine and loop will later produce, so wiring them in replaces the mock without redesigning screens.

| Phase | When | Work | Done when |
|---|---|---|---|
| A. Setup | 18 Dec | Repository, Vite + React + TypeScript skeleton, Vercel deploy of an empty page, one test call to Nexus Auto from `api/propose.ts` | The URL is live, a call returns a `model` field, and the cost question in PRD 11.2 is answered |
| B. UI | 18 to 19 Dec | All screens from PRD 9 on mock data: Start, Prepare, Workbench (three linked registers, virtualised keyboard-usable hex view, file list, rounds list, header figures), Result (four figures, table, chart), every state in PRD 9.4, export buttons, example-set picker, evidence colours + patterns + labels, reduced motion | The whole flow clicks through on the Vercel URL with mock data |
| C. Engine | 19 Dec | RDL types, parser, writer, evidence levels, score, checksums. A handwritten RDL for the SPC example rebuilds all 7 files exactly. Replace mock evidence with real engine output | Engine tests pass in CI, and the SPC example shows real evidence in the UI |
| D. Loop | 19 to 20 Dec | Analysers, digest, proposal loop, held-out test, CSV and JSON export | One generated level 1 format is decoded without help |
| E. Submit | 20 Dec | Benchmark run, README, make the repository public, video, screenshots, submission | Submitted by 18:00 UTC |

**Checkpoint, moved to 20 December 06:00 UTC** because the loop now comes last: if the loop cannot decode a level 1 format alone, switch to the assisted workbench described in PRD section 14. Cut in the PRD's order. The `.ksy` export moves to P1 under this plan. The engine is never cut: a finished UI without proof is not a valid entry.

## Decisions since the PRD

1. **Main demo example: real spectrometer files in Galactic SPC format.** Facts and ground truth are in `docs/ground-truth-spc.md`. **Never put anything from that file into a model prompt, a digest or any analyser setting.** It is used only to check results and to write tests.
2. **Two additions to the RDL in PRD section 7**, both needed for that example:
   - **Shared exponent scaling.** An integer field may take its scale from another field: `"scaleExp": { "field": "exponent", "bias": -32 }`, meaning `value = raw × 2^(exponent + bias)`. The raw integer is still what gets written back, as in PRD 7.3.
   - **Zero padding.** A new node `pad` holds a run of zero bytes of known length. It counts as **E1** (Consistent) whatever its length, so it is an exception to rule 5 in PRD 5.3, because these files have long reserved zero areas. A padding run that contains a non-zero byte fails the parse.
3. **Honesty about the example:** SPC is a publicly documented 1990s format, so the model may already know it. The video and README must say so. The generated formats in the benchmark are the real proof.
4. **Model option:** Open + closed, as recommended in PRD D1. Not yet confirmed by the owner, so check.

5. **Landing page (owner, 18 Dec).** This overrides PRD 9.2's "no separate marketing page". `/` is a landing page modelled on an owner-supplied UI sample; `/design` is the design system page, linked in the footer. The design guide is `C:\Users\USER\Downloads\design.md` (71UI), with one owner override: illustrations are allowed, and some must respond to pointer and keyboard. Logo is text only for now. On mobile every nav item sits in one drop-down menu.
6. **Colour stays evidence-only** on the landing page too: the sample's pastel blocks map to the four evidence levels, each with a pattern and a label.
7. **Local typecheck:** `node ../tamga/node_modules/typescript/bin/tsc -p tsconfig.local.json`. React's types resolve read-only from `../tamga`. Nothing is installed in this repository.

## Open questions for the owner

Ask these when they block work, not all at once.

1. **Sample file licence.** The SPC files come from a GPL-3.0 project, and their original author is not stated. Either keep them in `examples/spc/` with credit and a copy of the GPL-3.0 licence, and license the rest of the repository as MIT, or have the app download them at runtime. Ask before committing them.
2. **Where work runs.** The owner ran their previous hackathon project (Anceps) in GitHub Codespaces because this PC is slow. Ask whether Rosetta should work the same way. If it does, Nexus must also be connected inside the Codespace.
3. **Platform key / budget (resolved 19 Dec):** The key in Vercel's `FIREWORKS_API_KEY` is a Nexus Pro key from the buildathon pass, not a Fireworks platform key. App calls worked on it in practice and draw on the same Nexus Pro allowance as the coding agent. Fireworks has not been asked to approve this use; keep the per-visitor rate limit and output cap in place.
4. **Final name.** The owner likes names that are one real, unusual word and never compounds. "Rosetta" is the working name. Other products use it, including RosettaSciIO, which reads scientific file formats.

## Working rules on this computer

- **Owner rule, 18 Dec: never build or run a server locally. The only local check is the typecheck below. Vercel does builds and previews.**
- **Owner decision, 19 Dec: work runs in GitHub Codespaces**, set up as in the Anceps repo (`.devcontainer/devcontainer.json`). Installs, builds, tests and dev servers belong there, never on this PC. Nexus and Claude Code are installed by `.devcontainer/setup.sh`, and `nexus login` is done by hand in the Codespace. The Nexus Pro key from the buildathon pass is a Codespaces secret named `FIREWORKS_API_KEY`: never ask for it in chat and never commit, log or show it. The `codespace` scope is already on the `gh` token.
- **The computer is slow and has nearly crashed.** Never run `npm install`, builds, dev servers, previews, test runners or Playwright locally. In a Codespace they are fine. Tests and the benchmark may also run in GitHub Actions.
- If the owner allows a local install, first reuse packages from sibling projects in `C:\Users\USER\mynuclearcode\*\node_modules` with their full dependency trees, add them to `package.json` at the copied versions, and only then download what is missing with `npm install --prefer-offline`. Report what was copied and what was downloaded.
- Versions known to exist in sibling projects: Vite 8.3.6, React 19.3.1, TypeScript 5.9.3, zod 4.6.7, vitest 4.1.9 (all in `../tamga/node_modules`). Do not guess version numbers.
- A light typecheck is allowed: `node ../tamga/node_modules/typescript/bin/tsc -p <tsconfig> --noEmit`.
- Kaitai Struct's compiler is GPL-3.0-or-later. Use it in CI only, never in the shipped bundle.
- Git: commit only when the owner asks. Never push to `main`. Work on a named branch, open a pull request, merge it with a merge commit (not squash), then delete the branch locally and on GitHub. The GitHub repository is **private** for now, at the owner's request (18 Dec). The rules require a public repository, so it must be made public in phase E, before submitting.
- Use Git Bash for `nexus` commands, because PowerShell breaks the installer.

## Nexus facts (checked 16 December)

- Coding agent: `nexus claude` points Claude Code at Nexus Auto. Run `nexus claude status` to check, `nexus claude usage` for per-session use and `nexus claude off` to revert.
- **Inside the app:** OpenAI-style API at `https://api.fireworks.ai/inference/v1`, model `auto`, `Authorization: Bearer fw_…`, using a **Nexus Pro key from the buildathon pass** (stored in Vercel as `FIREWORKS_API_KEY`), not a Fireworks platform key. App calls worked on it in practice and draw on the same Nexus Pro allowance as the coding agent. This is what happened in testing; do not claim Fireworks has approved this use.
- The response's `model` field names the model that served each call. Structured output, streaming and image input are not documented for `auto`, so do not rely on them.
- Pro plans cannot pin a model (HTTP 403). When included usage runs out, requests pause until the window resets.
- Keep `docs/nexus.md` up to date with each day's tasks, which models served them and what changed. The submission must explain how Nexus contributed.

## Submission reminders

- The video needs a **human speaker**. AI voiceovers make the entry ineligible. It must include the line "My favorite feature about Fireworks Nexus is…".
- Include a redacted Nexus dashboard screenshot from the owner's account.
- Disclose AI assistance. That includes that the PRD, this handover and the SPC research were produced with Claude on 16 to 18 December, before Nexus was connected. None of it is code.
