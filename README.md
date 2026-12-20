<div align="center">
  <img src="public/logo.svg" alt="Rosetta logo" height="72" />
  <h1>Rosetta</h1>
  <p><em>Unknown file formats, decoded and proven.</em></p>
  <p>
    <a href="https://github.com/Dominion116/rosetta/actions/workflows/ci.yml"><img src="https://github.com/Dominion116/rosetta/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
    <a href="https://rosetta-lake.vercel.app"><img src="https://img.shields.io/badge/demo-live-2a2b2e?style=flat-square" alt="Live demo" /></a>
    <img src="https://img.shields.io/badge/node-24-3c873a?style=flat-square" alt="Node 24" />
    <img src="https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square" alt="TypeScript 5.9" />
    <img src="https://img.shields.io/badge/Vite-8.3-646cff?style=flat-square" alt="Vite 8.3" />
  </p>
  <p>
    <a href="https://rosetta-lake.vercel.app">Landing</a> ·
    <a href="https://rosetta-lake.vercel.app/app">Workbench</a> ·
    <a href="https://rosetta-lake.vercel.app/docs">Documentation</a> ·
    <a href="https://rosetta-lake.vercel.app/design">Design system</a> ·
    <a href="https://rosetta-lake.vercel.app/privacy">Privacy</a> ·
    <a href="https://rosetta-lake.vercel.app/terms">Terms</a> ·
    <a href="docs/nexus.md">Nexus log</a> ·
    <a href="prd.md">PRD</a>
  </p>
</div>

Rosetta reads files nobody can open any more. Drop in 3 to 10 files in an unknown binary format, and a language model proposes a layout. Ordinary code then takes every file apart, rebuilds it from the decoded fields and compares the result byte for byte. The model never decides whether it is right.

> [!NOTE]
> Rebuilding a file exactly is only the entry condition. Rosetta also reports how many bytes are explained, and by what evidence, so a guess is never presented as a fact.

## What it does

- **Works out the layout.** Analysers in a Web Worker look for record periods, counts, size relations, offsets, checksums, timestamps, number types, strings and known values. Nexus Auto combines those findings into a description patch. If Nexus cannot answer, Claude can step in as a backup.
- **Proves every byte.** The RDL engine parses and rebuilds every training sample. Any mismatch rejects the patch and becomes a counterexample for the next round.
- **Shows the evidence.** Each byte is Proven, Anchored, Consistent or Unexplained — with a colour, a pattern and a text label, never colour alone.
- **Keeps one file back.** With four or more samples, the held-out file is never shown to the model or the analysers during the search.
- **Three linked registers.** Bytes, structure and meaning highlight together in a virtualised, keyboard-usable hex view.
- **Honest states.** No progress, likely compressed or encrypted, unrelated files, model unavailable and budget used up are all designed states.
- **Take it with you.** CSV and JSON exports carry the decoded values and their evidence.

## Live demo

- **Landing:** https://rosetta-lake.vercel.app
- **Workbench:** https://rosetta-lake.vercel.app/app
- **Design system:** https://rosetta-lake.vercel.app/design

### Screenshots

| Landing | Start |
|---|---|
| ![Landing page](docs/screenshots/landing.png) | ![Workbench start screen](docs/screenshots/start.png) |
| **Prepare** | **Workbench** |
| ![Prepare screen showing files, known values, note and digest](docs/screenshots/prepare.png) | ![Workbench with bytes, structure and rounds](docs/screenshots/workbench.png) |
| **Result** | |
| ![Result screen with figures, decoded table, chart and exports](docs/screenshots/result.png) | |

Captured from the Galactic SPC spectra example on 20 December 2026.

### How to test the app

**In the browser (about two minutes).** Open https://rosetta-lake.vercel.app/app and pick an example:

1. **Galactic SPC spectra** — opens on Prepare with 7 files, one held out. Check the "What will be sent to the model" panel shows the digest (findings, 48 of 4,096 hex bytes, known value, note). Click **Start the run**. On the Workbench, click a field or a byte to see the three registers highlight together; use the arrow keys in the hex view. **View result** shows four figures, the decoded table, the spectrum chart and CSV / JSON export buttons. Expected: 7 / 7 rebuilt, held-out passed, 0% unexplained.
2. **Data logger** — this runs the live loop. It needs the deployed `/api/propose` (it will not work on a bare `npm run dev` without a key, unless `vercel dev` is running). After **Start the run**, rounds appear as the model replies, with the model that served each one and how long it took. Expected: 5 / 5 rebuilt, held-out passed, 0% unexplained.
3. **Instrument export** — a generated level 2 format with a length-prefixed name and a calibration table. This example uses a recorded run so it works offline; step through it the same way.
4. **Your own files** — drop 3 to 10 files of the same unknown format, up to 1 MB each. Try 2 files (rejected: need at least 3), an empty file, an exact duplicate, and 11 files to see the validation messages. A valid custom upload currently opens a placeholder run marked no progress; only the **Data logger** example runs the live proposal loop.

Things to check while clicking through:

- **Evidence is never colour alone.** Every level has a colour, a pattern and a text label (Proven, Anchored, Consistent, Unexplained).
- **Keyboard and reduced motion.** The hex view is reachable and usable with Tab and the arrow keys; with "reduce motion" turned on, animations stop.
- **Responsive layout.** Narrow the window to phone width: the nav collapses into one menu and nothing scrolls sideways.
- **States.** Prepare has a "Preview a state" selector (marked mock data) to open each designed state: no progress, compressed or encrypted, unrelated files, model unavailable, budget used up.
- **Exports.** Download the CSV and JSON from Result and confirm the decoded values and evidence labels are present.

**Automated checks (in a Codespace or with Node 24):**

```bash
npm test             # 56 unit and integration tests; live benchmark suites skip without PROPOSE_URL
npm run typecheck    # TypeScript
npm run build        # production bundle
```

Live loop check against the deployed API:

```bash
PROPOSE_URL=https://rosetta-lake.vercel.app/api/propose npm run bench:level1
```

### Example sets

Three example sets are included:

| Example | What it shows |
|---|---|
| **Galactic SPC spectra** | 7 real spectrometer files decoded with a handwritten RDL. Files are fetched at runtime from their source repository. |
| **Data logger** | A generated level 1 format. Runs the live loop: analysers in the worker, the configured model through `/api/propose`, engine checks in the browser. |
| **Instrument export** | A generated level 2 format with a length-prefixed name and a calibration table. |

## How the proof works

| Level | Name | Display | Rule |
|---|---|---|---|
| E3 | **Proven** | Green, solid | A derived field recalculated correctly in every sample with at least two different values, or a checksum matching in at least two samples. |
| E2 | **Anchored** | Blue, dotted edge | A decoded value equals a value the user supplied from outside the file. |
| E1 | **Consistent** | Amber, striped | Parses in every sample and passes a plausibility test. Constants and zero padding sit here. |
| E0 | **Unexplained** | Red, crosshatch | Everything else, including raw unknown bytes and long unanchored `u8` runs. |

The score is average byte points (E0 = 0, E1 = 1, E2 = 2, E3 = 3) minus `0.002 × nodes`. A patch is kept only if it rebuilds every training sample exactly and raises the score by at least `0.001`.

```
samples ──► Analyse ──► Propose ──► Check ──► Keep or reject ──┐
              (code)      (model)     (code)      (code)        │
                            ▲                                  │
                            └── counterexamples + what is left ┘
                                                   │
                                                   ▼
                                Held-out test ──► Name and export
```

### RDL

Rosetta uses a small JSON description language internally and validates it with zod. It supports structs, integers (8–64 bit, signed or unsigned, either endian, scaled or shared-exponent scaled), floats with raw-bit preservation, text, constants, arrays, switches, checksums, times, zero padding and unknown blocks. Derived fields are recalculated by the writer, never copied.

See [`examples/spc/spc.rdl.json`](examples/spc/spc.rdl.json) for a complete description.

## Benchmark results (PRD 13.2)

> [!NOTE]
> These results were measured on **Fireworks Nexus Auto** (`model: "auto"`), before `/api/propose` had an Anthropic backup. No benchmark call went to Claude.

Run on 19 December 2026 (17:12 UTC) against the production `POST /api/propose` while it used Nexus Auto, with six seeded generated formats (two per level), five samples each and the last sample held out. No hints or anchors were given. Settings: model `auto`, at most 12 rounds, stop after 3 rounds without progress. Raw results are in [`bench/results/latest.json`](bench/results/latest.json). This was the second run that day; results vary between runs because Nexus Auto chooses different models. In the earlier run `level2b-31` decoded exactly but with wrong root borders; in this run it failed.

| Format | Level | Analysers only | Nexus Auto |
|---|---|---|---|
| `level1-7` | 1 | Decoded, borders correct, 0% unexplained | Decoded, borders correct, 0% unexplained, 1 round, `deepseek-v4p1-flash-1214-ultrafast`, 2.4 s |
| `level1b-11` | 1 | Decoded, borders correct, 0% unexplained | Decoded, borders correct, 0% unexplained, 1 round, `deepseek-v4p1-flash-1214-ultrafast`, 2.4 s |
| `level2a-21` | 2 | Not decoded, 100% unexplained | Decoded, 0% unexplained, 2 rounds (1 accepted, 1 rejected), `glm-5p3`, 29.8 s; record borders wrong (field segmentation in records) |
| `level2b-31` | 2 | Not decoded, 100% unexplained | Not decoded; two unusable replies and one patch that parsed past the end of the file, 3 rounds, 25.4 s |
| `level3a-41` | 3 | Not decoded, 100% unexplained | Not decoded; three rounds returned unusable patches, 20.8 s |
| `level3b-51` | 3 | Not decoded, 33.2% unexplained, held-out failed | Not decoded; three rejected patches (header padding mismatch and unusable replies), 21.5 s |

| PRD 13.2 measure | Result |
|---|---|
| Accepted descriptions that rebuild every training file | 100% (the loop never kept a patch that failed the rebuild check) |
| Decoded formats (0% unexplained and held-out passed) | Analysers only: 2 of 6 (both level 1). Nexus Auto: 3 of 6 (both level 1 and `level2a-21`). |
| Level 1 formats with correct field borders | Analysers only: 2 of 2. Nexus Auto: 2 of 2 (target 4 of 4). |
| Level 2 formats with correct field borders | Nexus Auto: 0 of 2 whole-description (root borders correct on `level2a-21`, record borders wrong; target 3 of 4). |
| Level 3 formats with correct field borders | Nexus Auto: 0 of 2 (target 1 of 4). |
| Fields labelled Proven that are actually wrong | 0 in every run. |
| Median Nexus Auto run time | 21.1 s (target under 90 s); analysers-only runs took under 5 ms. |

**What it could not do:** the fixed rules alone cannot handle variable headers, offsets or checksums, so they stopped at level 1. Nexus Auto decoded `level2a-21` exactly but got the record field borders wrong, and on this run it failed `level2b-31` after two unusable replies and one patch that overran the file. Neither method decoded level 3: `level3a-41` received three unusable model replies, and `level3b-51` failed on header padding and unusable replies instead of modelling record variants. Exact rebuilding and 0% unexplained do not by themselves prove that field borders are semantically right; the border check is reported separately for that reason.

Other verified checks:

| Check | Result |
|---|---|
| Real SPC spectra (7 files, handwritten RDL) | Rebuilt 7 / 7; held-out `MERC.SPC` passed; 0% unexplained; 0.5% proven or anchored. |
| Data logger live loop (production UI) | Rebuilt 5 / 5; held-out passed; 0% unexplained; 14.5% proven or anchored. |
| Engine, loop and API tests | 56 passing in CI (`npm test`); the two live benchmark suites are skipped unless `PROPOSE_URL` is set. |

## Getting started

The repository is set up for GitHub Codespaces (`.devcontainer/`). Locally, Node 24 is required.

```bash
npm install
npm run dev        # Vite dev server
npm run typecheck  # TypeScript
npm test           # vitest: engine, SPC rebuild, loop, analysers
npm run build      # production bundle
```

To run the live benchmarks against a deployed `/api/propose`:

```bash
PROPOSE_URL=https://rosetta-lake.vercel.app/api/propose npm run bench:level1  # one level 1 format
PROPOSE_URL=https://rosetta-lake.vercel.app/api/propose npm run bench         # all six formats, both modes
```

The SPC sample files are downloaded at runtime and in tests (cached under `tests/.cache/`, ignored by git). They are not committed to this repository.

### Environment

`POST /api/propose` calls Nexus Auto first. Anthropic is only a backup: if Nexus cannot answer (unreachable, 5xx, rate limited or allowance used up) and `ANTHROPIC_API_KEY` is set, the same request goes to Claude. An unusable Nexus reply is not a failure; it gets the normal repair attempt on Nexus. With neither key set, it returns `model_unavailable`.

| Variable | Purpose |
|---|---|
| `FIREWORKS_API_KEY` | Primary. Nexus Pro key from the buildathon pass (`fw_…`) used to call Nexus Auto (`model: "auto"`). App calls worked on it in practice and draw on the same Nexus Pro allowance as the coding agent. |
| `ANTHROPIC_API_KEY` | Optional backup. Used only when Nexus Auto cannot answer, or when `FIREWORKS_API_KEY` is not set. Backup calls are billed to that Anthropic account. |
| `ANTHROPIC_MODEL` | Optional. The Claude model for backup calls. Default `claude-sonnet-5-5`. The round trail records the model named in each reply, so backup rounds are visible. |

Set them in Vercel's environment settings for deployments.

> [!WARNING]
> Never commit the Anthropic or Fireworks key. The server never logs prompts, excerpts, notes or the key.

## Architecture

```
Browser                                         Vercel
┌───────────────────────────────┐              ┌────────────────────┐
│ React UI                      │   digest     │ POST /api/propose  │
│ Web Worker                    │ ───────────► │  validate, limit,  │
│  engine: parse, write, score  │              │  build the prompt  │
│  analysers                    │ ◄─────────── │                    │
│  loop controller              │   patches    └─────────┬──────────┘
└───────────────────────────────┘                        ▼
   original files never leave                Fireworks API, model "auto"
```

The loop runs in the browser and the server is stateless. Files stay in the browser. Up to 4 KB of hex excerpts per round, with findings, field names and the user's note, leave it — the Prepare screen shows exactly what is sent.

### Project layout

```
api/propose.ts          stateless Vercel function calling Nexus Auto (Anthropic as backup)
src/engine/             RDL types, parser, writer, checksums, evidence, score
src/analyse/            analysers and Web Worker runner
src/loop/               digest, patch application, controller, API client, run adapter
src/export/             CSV and JSON exports
src/app/                Start, Prepare, Workbench, Result
src/landing/            landing page sections
src/design/             design system page
src/mock/               typed mock runs and real SPC adapter
src/styles/             design tokens and responsive styles
bench/                  seeded generated formats and live benchmark
examples/spc/           handwritten SPC description (no sample files)
tests/                  vitest suites
docs/nexus.md           daily Nexus usage log
docs/ground-truth-spc.md  SPC layout notes (never sent to the model)
```

## Privacy and cost

- **Files stay in the browser.** Only bounded digests leave it.
- **Stateless server.** No database, no logging of excerpts, notes or prompts.
- **Bounded work.** 1 MB per file, 100,000 array items, nesting depth 8 and a 2-second parse limit.
- **Per-visitor rate limit.** `/api/propose` allows 40 requests per 10 minutes per visitor address. The limit is kept in memory on each stateless function instance, so it is best effort; the real ceiling is the provider's own allowance or spend limit.
- **Provider and cost.** Digests go to Nexus Auto; only if Nexus cannot answer and `ANTHROPIC_API_KEY` is set do they go to Anthropic, billed to that account. The key in Vercel's `FIREWORKS_API_KEY` is a Nexus Pro key from the buildathon pass, not a Fireworks platform key. App calls to `/api/propose` worked on it in practice and draw on the same Nexus Pro allowance as the coding agent. That is what happened in testing, not a statement that Fireworks has approved this use. See [`docs/nexus.md`](docs/nexus.md).

## Nexus

Rosetta is an entry for the **Fireworks Ultra-fast Buildathon** (Indie track, Open + closed model option).

- **Building Rosetta:** the code was written with Claude Code connected to Nexus Auto. The coding agent session was served by `deepseek-v4p1-flash-1214-ultrafast`.
- **Inside Rosetta:** until 20 December 2026, `/api/propose` called Nexus Auto (`model: "auto"`); live app calls and the benchmark above were served by `deepseek-v4p1-flash-1214-ultrafast` and `glm-5p3`. It still calls Nexus Auto first; since 20 December, if `ANTHROPIC_API_KEY` is set, Claude answers only the rounds Nexus could not. Either way, the round trail records the served `model`, token use and time.

## AI assistance

- The PRD, handover and SPC research notes were drafted with Claude on 16–18 December, before Nexus was connected. None of that is code.
- The repository setup, landing page and Codespaces container were done before Nexus was connected.
- Rosetta's code was written with Claude Code connected to Nexus Auto; the coding agent session was served by `deepseek-v4p1-flash-1214-ultrafast`.
- Live calls from the app to `/api/propose` were served by `deepseek-v4p1-flash-1214-ultrafast` and `glm-5p3` while it used Nexus Auto. With `ANTHROPIC_API_KEY` set, Claude (`ANTHROPIC_MODEL`, default `claude-sonnet-5-5`) answers only the rounds Nexus could not, and the round trail shows which. The coding agent was and remains Nexus Auto.
- Daily tasks, models and changes are recorded in [`docs/nexus.md`](docs/nexus.md).

## Credits

- **SPC sample files:** test data from [rohanisaac/spc](https://github.com/rohanisaac/spc), licensed [GPL-3.0](https://www.gnu.org/licenses/gpl-3.0.html). The files belong to that project and its original authors. They are downloaded at runtime by the app and at test time by the tests (cached under `tests/.cache/`), and are not committed or redistributed in this repository. The SPC format is publicly documented, so a model may already know it; the generated benchmark formats are the real test. This repository's own code is MIT-licensed; see [`LICENSE`](LICENSE).
- **Kaitai Struct:** the compiler is GPL-3.0-or-later and is not shipped in this bundle. `.ksy` export is planned for P1.
- **Design:** quiet precision with pale stone, architectural corners and colour reserved for evidence levels. See the [design system](https://rosetta-lake.vercel.app/design).
