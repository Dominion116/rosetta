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

- **Works out the layout.** Analysers in a Web Worker look for record periods, counts, size relations, offsets, checksums, timestamps, number types, strings and known values. Nexus Auto combines those findings into a description patch.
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

Three example sets are included:

| Example | What it shows |
|---|---|
| **Galactic SPC spectra** | 7 real spectrometer files decoded with a handwritten RDL. Files are fetched at runtime from their source repository. |
| **Data logger** | A generated level 1 format. Runs the live loop: analysers in the worker, Nexus Auto through `/api/propose`, engine checks in the browser. |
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
              (code)    (Nexus Auto)  (code)      (code)        │
                            ▲                                  │
                            └── counterexamples + what is left ┘
                                                   │
                                                   ▼
                                Held-out test ──► Name and export
```

### RDL

Rosetta uses a small JSON description language internally and validates it with zod. It supports structs, integers (8–64 bit, signed or unsigned, either endian, scaled or shared-exponent scaled), floats with raw-bit preservation, text, constants, arrays, switches, checksums, times, zero padding and unknown blocks. Derived fields are recalculated by the writer, never copied.

See [`examples/spc/spc.rdl.json`](examples/spc/spc.rdl.json) for a complete description.

## Results

| Check | Result |
|---|---|
| Generated level 1 format (seed 7, 5 files, one held out, no hints) | Decoded in 1 round by `deepseek-v4p1-flash-1214-ultrafast`; rebuilt 5 / 5; held-out passed; 0% unexplained; field borders matched ground truth. |
| Real SPC spectra (7 files, handwritten RDL) | Rebuilt 7 / 7; held-out `MERC.SPC` passed; 0% unexplained; 0.5% proven or anchored (3 derived fields Proven, `firstX` Anchored). |
| Data logger live loop (production UI) | Rebuilt 5 / 5; held-out passed; 0% unexplained; 14.5% proven or anchored. |
| Engine and loop tests | 36 passing in CI (`npm test`); 1 live benchmark skipped unless `PROPOSE_URL` is set. |

The full seeded benchmark suite (development and test formats across three levels) is being prepared for the final submission; this README will publish the real numbers, including failures.

## Getting started

The repository is set up for GitHub Codespaces (`.devcontainer/`). Locally, Node 24 is required.

```bash
npm install
npm run dev        # Vite dev server
npm run typecheck  # TypeScript
npm test           # vitest: engine, SPC rebuild, loop, analysers
npm run build      # production bundle
```

To run the live level 1 benchmark against a deployed `/api/propose`:

```bash
PROPOSE_URL=https://rosetta-lake.vercel.app/api/propose npm run bench:level1
```

The SPC sample files are downloaded at runtime and in tests (cached under `tests/.cache/`, ignored by git). They are not committed to this repository.

### Environment

`POST /api/propose` needs one server-side environment variable:

| Variable | Purpose |
|---|---|
| `FIREWORKS_API_KEY` | Fireworks platform key (`fw_…`) used to call Nexus Auto (`model: "auto"`). Set it in Vercel's environment settings for deployments. |

> [!WARNING]
> Never commit the Fireworks key. The server never logs prompts, excerpts, notes or the key.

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
api/propose.ts          stateless Vercel function calling Nexus Auto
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
- **Separate billing.** Nexus and the Fireworks platform use separate accounts. A platform key does not carry a Nexus plan; app calls are billed to the Fireworks platform account. See [`docs/nexus.md`](docs/nexus.md).

## Nexus and AI disclosure

Rosetta is an entry for the **Fireworks Ultra-fast Buildathon** (Indie track, Open + closed model option).

- **Building Rosetta:** the code was written with Claude Code connected to Nexus Auto. The coding agent session was served by `deepseek-v4p1-flash-1214-ultrafast`. The repository setup, landing page and Codespaces container were done before Nexus was connected.
- **Inside Rosetta:** `/api/propose` calls Nexus Auto (`model: "auto"`) and records the served `model`, token use and time in the round trail. Live app calls were served by `deepseek-v4p1-flash-1214-ultrafast` and `glm-5p3`.
- **Disclosure:** the PRD, handover and SPC research notes were drafted with Claude on 16–18 December, before Nexus was connected. None of that is code.
- Daily tasks, models and changes are recorded in [`docs/nexus.md`](docs/nexus.md).

## Credits

- **SPC sample files:** test data from [rohanisaac/spc](https://github.com/rohanisaac/spc), licensed GPL-3.0. The files are downloaded at runtime and in tests, not redistributed in this repository.
- **Kaitai Struct:** the compiler is GPL-3.0-or-later and is not shipped in this bundle. `.ksy` export is planned for P1.
- **Design:** quiet precision with pale stone, architectural corners and colour reserved for evidence levels. See the [design system](https://rosetta-lake.vercel.app/design).
