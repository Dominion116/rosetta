# How Rosetta uses Fireworks Nexus

This log is kept daily for the buildathon submission. It records which tasks
went through Nexus Auto, which model served each one and what changed.

## Before Nexus was connected

The following work was done **before Nexus was connected to the coding agent**
for Rosetta, so it is not part of the Nexus session usage:

- **18 December:** local repository, private GitHub repository
  `Dominion116/rosetta`, PRD and handover (`e901130`).
- **18 December:** landing page and design system page
  (`791282a`, merged in `5411b24`).
- **19 December:** Codespaces dev container setup
  (`544da89`, `7c2faf2`, merged in `b48197d`).

`nexus claude usage` on 19 December listed only the session below, which
confirms those earlier commits were not made through Nexus.

The PRD, handover and SPC ground-truth notes were drafted with Claude on 16 to
18 December, before Nexus was connected. None of that is code.

## 19 December 2026: Phase A setup

**Coding agent connection.** Confirmed at the start of the session:

- `/model` shows Nexus Auto (`auto`).
- `nexus claude status`: connection on, provider Fireworks, model `auto`.
- `nexus claude usage` lists session `80ab4c60` ("Nexus Auto Phase A setup").
  At the first check: 1 call, 23.1K input and 370 output tokens, $0.0037,
  served by `deepseek-v4p1-flash-1214-ultrafast`.

**Tasks in this session:**

- Created this log (`docs/nexus.md`).
- Wrote `api/propose.ts`: stateless Vercel function that validates the digest
  with zod, calls Nexus Auto (`model: "auto"`) on the Fireworks OpenAI-style
  endpoint, asks for JSON patches and allows one repair attempt.
- Added `zod` 4.6.7 and extended the typecheck to cover `api/`.
- Merged PR #3 and deployed through Vercel. The live route
  `POST https://rosetta-lake.vercel.app/api/propose` returned 200.
- Live test call (19 Dec, `runId: phase-a-test`, minimal digest with one hex
  excerpt `544c4f47`): the reply named the served model
  `deepseek-v4p1-flash-1214-ultrafast` and reported 267 input and 1290 output
  tokens in 1853 ms. The function returned one valid patch, so the schema
  validation, upstream call and response shape all work on Vercel.

**Cost question (PRD 11.2).** Corrected 19 December 2026. The earlier text
here was inferred from the Fireworks Nexus documentation and the plans page,
and it turned out to be wrong in practice. The key stored in Vercel's
`FIREWORKS_API_KEY` is a Nexus Pro key from the buildathon pass, not a
Fireworks platform key. Calls from `api/propose` to Nexus Auto
(`model: "auto"`) work on it, and in practice they draw on the same Nexus Pro
allowance as the coding agent. That is what happened in our tests; it is not a
claim that Fireworks has approved this use. Keep the per-visitor rate limit and
the output cap in place so app calls stay within the allowance.

## 19 December 2026: Phase B UI

**Coding agent connection.** Same session (`80ab4c60`), still served by
`deepseek-v4p1-flash-1214-ultrafast` for every call.

**Tasks in this session:**

- Built the full flow on typed mock runs (`src/mock/`): Start, Prepare,
  Workbench (virtualised keyboard hex view, three linked registers, file list,
  rounds list and model trail, header figures), Result (four figures, table,
  chart, weak or ambiguous fields, CSV and JSON export).
- Designed every PRD 9.4 state: no progress, likely compressed or encrypted,
  files look unrelated, model unavailable (with a recorded run clearly labelled),
  and budget used up. Each is reachable from Prepare's state preview.
- Added the three example sets and the custom-file drop zone with validation.
- Fixed landing page responsiveness across 320 to 1440 px, removed horizontal
  overflow, and hid scrollbars everywhere while keeping content scrollable.
- Checked with Chromium at 320, 360, 375, 414, 480, 640, 768, 1024, 1280 and
  1440 px: no horizontal page overflow on `/`, `/design` or `/app`; full flow,
  states, keyboard hex navigation and downloads exercised with no console errors.

## 19 December 2026: Phase C engine

**Coding agent connection.** Same session (`80ab4c60`), still served by
`deepseek-v4p1-flash-1214-ultrafast`.

**Tasks in this session:**

- Wrote the RDL engine in `src/engine/`: RDL types and validation, parser,
  writer, checksums (CRC-32, Adler-32, CRC-16 CCITT-FALSE/MODBUS/ARC, sum8,
  xor8), evidence rules from PRD 5.2 and 5.3, score and limits.
- Added the handwritten SPC description in `examples/spc/spc.rdl.json`. It
  parses and rebuilds all 7 real SPC files byte for byte.
- Added vitest and 25 engine tests, including the real SPC rebuild. The SPC
  files are downloaded at test time from the source repository and checked by
  SHA-256; they are not committed to this MIT repository.
- Added GitHub Actions CI (`.github/workflows/ci.yml`) running typecheck,
  tests and build.
- Replaced the mock SPC evidence in the UI with real engine output: the app
  downloads the 7 SPC files at runtime, runs the engine in the browser, and
  shows the real fields, evidence levels, figures, table and chart.

**Checks:**

- `npm run typecheck`, `npm test` (25 tests) and `npm run build` pass locally.
- Real SPC result in the UI: `Rebuilt 7 / 7 · Held-out passed · Unexplained 0% ·
  Proven or anchored 0.5%`, with 3 derived fields Proven, `firstX` Anchored and
  the remaining fields Consistent. No console errors and no horizontal overflow
  at 375 px.

## 19 December 2026: Phase D loop

**Coding agent connection.** Same session (`80ab4c60`), still served by
`deepseek-v4p1-flash-1214-ultrafast`.

**Tasks in this session:**

- Wrote the analysers (`src/analyse/`): alignment, strings, record period,
  counts, size relations, offsets, checksums, timestamps, number types,
  entropy and anchor search. They run in a Web Worker (`src/worker.ts`).
- Wrote the digest builder, patch application, proposal loop controller,
  browser API client and real exports (CSV and JSON from engine output).
- Updated `/api/propose` with the RDL patch schema and prompt. A bundling
  failure in production (importing schemas from `src/`) was fixed by keeping
  the zod schemas inside the function.
- Added `bench/generators.ts` for a seeded generated level 1 format and a live
  benchmark (`npm run bench:level1` with `PROPOSE_URL`). The generated files,
  findings and digest never contain the true description.
- Wired the Data logger example in the UI to the live loop: analysers in the
  worker, real digest in Prepare, Nexus Auto via `/api/propose`, engine checks
  before keeping a patch, Stop keeps the best description so far.

**Live benchmark result (19 Dec, production `/api/propose`):**

- Generated level 1 format (seed 7, 5 files, one held out, no hints or anchors).
- Round 1 accepted in one step, served by `deepseek-v4p1-flash-1214-ultrafast`,
  1,823 input and 1,390 output tokens, 1,857 ms.
- Rebuilt 5 / 5 exactly, held-out file passed, unexplained 0%, field borders
  matched the generator's ground truth.
- `glm-5p3` also served a connectivity check of the updated endpoint.

**Live UI loop (Data logger, production):**

- The Data logger example runs the real loop in the browser: analysers in the
  Web Worker, real digest, `/api/propose`, engine rebuild checks.
- Round 1 was rejected with a counterexample at 0x0008 (padding mismatch).
  Round 2 was accepted: rebuilt 5 / 5, held-out passed, unexplained 0%,
  proven or anchored 14.5%. Served by `deepseek-v4p1-flash-1214-ultrafast`.
- Hardening added along the way: empty or invalid model replies become a
  rejected round and retry; checksum ranges accept a field ending at the
  checksum; anonymous struct wrappers in patches are flattened; analysers
  exclude trailing checksum bytes from record and count detection.

## 19 December 2026: Logo

Three logo concepts were designed as SVG and rendered to PNG using the
evidence palette and patterns. The owner chose **Byte Monogram** (a blocky R
whose stem is four bytes turning from unexplained to proven). It replaced
`public/favicon.svg`, was added as `public/logo.svg`, and now appears in the
navigation, footer, design-system wordmark and README header. The other
concepts were deleted; the chosen sheet stays in `docs/logo/byte-monogram.png`.

## 19 December 2026: Docs, privacy and terms

Added three pages to the site: a three-column documentation page at `/docs`
(section navigation, detailed guide and quick-reference aside), a plain-language
`/privacy` page and a `/terms` page. Linked them from the navigation, footer
and README, and added Vercel rewrites for the new routes.

## 19 December 2026: Launch checklist

Added a custom 404 page, per-route titles and descriptions, Open Graph and
Twitter metadata with a 1200×630 OG image, a full favicon set and web
manifest, `robots.txt`, `sitemap.xml`, hero CTAs above the fold, a sticky
mobile CTA, loading states and form error states. Re-audited all routes at
320–1440 px with no horizontal overflow.

## 19 December 2026: Phase E benchmark and launch tasks

- Ran the PRD 13.2 benchmark on six seeded generated formats (two per level),
  five files each with one held out, each format run twice: analysers and fixed
  rules alone, and with Nexus Auto through production `/api/propose`.
  - Analysers only decoded both level 1 formats and nothing at level 2 or 3.
  - Nexus Auto decoded both level 1 and both level 2 formats (0% unexplained,
    held-out passed), served by `deepseek-v4p1-flash-1214-ultrafast` (level 1)
    and `glm-5p3` (level 2). It failed both level 3 formats: three unusable
    replies on `level3a`, and three rejected patches on `level3b` where it
    treated the record `kind` as a constant instead of a switch.
  - Field borders were not always semantically right even when rebuilding was
    exact; the README reports every failure and `bench/results/latest.json`
    holds the raw results.
- Added an MIT `LICENSE`, strengthened the SPC sample-file credit in the README
  (GPL-3.0 source, downloaded at runtime, not committed), added an AI assistance
  section to the README matching this log, and updated the State section of
  `CLAUDE.md`.
- Added a best-effort per-visitor rate limit to `/api/propose`: 40 requests per
  10 minutes per address, kept in memory per function instance, returning
  `rate_limited` (429) with `Retry-After`. Tested with a mock upstream.
- Scanned all 39 commits and tracked files for secret-like strings: 0 matches.

## 19 December 2026: Benchmark rerun and repository visibility

- Reran the PRD 13.2 benchmark against production `/api/propose` after the
  rate-limit change. Analysers only decoded both level 1 formats. Nexus Auto
  decoded both level 1 formats and `level2a-21`, and failed `level2b-31` on
  this run (two unusable replies, one overrunning patch), `level3a-41`
  (three unusable replies) and `level3b-51` (padding mismatch and unusable
  replies). The earlier run decoded `level2b-31` with wrong root borders, so
  results vary between runs. README and `bench/results/latest.json` updated.
- Attempted to make the GitHub repository public with the Codespace `gh`
  token; GitHub returned 403 / 401 because the token lacks admin permission.
  The owner changed the repository visibility to public on 19 December 2026;
  unauthenticated access to the repository page, README and CI badge returns 200.

## 20 December 2026: README testing guide and screenshots

Added a "How to test the app" section to the README (browser walkthrough of the
three examples, validation checks, keyboard and responsive checks, automated
commands) and five screenshots of the live app in `docs/screenshots/`
(landing, start, prepare, workbench, result), captured from the Galactic SPC
spectra example against the local dev server in the Codespace.

Fixed a layout bug on `/docs`: the numbered steps in Quick start and Proposal
loop were CSS grid containers, so each inline fragment (text, `code`, `strong`)
became its own grid item and the text broke into vertical columns. Steps now use
a positioned counter. Also stopped `checksum` and loop-constant labels wrapping
mid-word in the docs tables and aside.

## 20 December 2026: App can call Anthropic

- `/api/propose` can now call Anthropic's Claude through the Messages API, as
  a backup only. Nexus Auto (`FIREWORKS_API_KEY`, `model: "auto"`) is still
  called first. If Nexus cannot answer (unreachable, 5xx, rate limited or
  allowance used up) and `ANTHROPIC_API_KEY` is set, the same request goes to
  Claude (`ANTHROPIC_MODEL`, default `claude-sonnet-5-5`). An unusable Nexus
  reply is repaired on Nexus, not sent to Claude. The round trail records the
  model named in each reply, so any backup round shows a Claude model.
- A first version of this change, merged earlier the same day (PR #25), made
  Claude the main provider whenever the key was set. That was corrected before
  any key was added (PR #26).
- Error codes, the one repair attempt, the zod schemas, the per-visitor rate
  limit and the response shape are unchanged. Anthropic 429 maps to
  `rate_limited`, a "credit balance" error to `budget_exhausted`, and 401, 403,
  5xx and 529 to `model_unavailable`, which still offers the recorded run.
- Error messages in the workbench are provider-neutral, since a failure can
  come from either provider. The landing page still names Nexus Auto as the
  model that proposes, with Claude as the backup.
- The benchmark in the README was measured on Nexus Auto on 19 December and is
  labelled as such; no benchmark call went to Claude.
- The coding agent that wrote this change was and remains Claude Code on Nexus
  Auto.

## Model trail

| Date | Session | Model reported | What it did |
|---|---|---|---|
| 19 Dec 2026 | `80ab4c60` | `deepseek-v4p1-flash-1214-ultrafast` (coding agent); `deepseek-v4p1-flash-1214-ultrafast` and `glm-5p3` (app calls) | Phase A (`api/propose.ts`, Vercel deploy, live test call), Phase B (mock runs, full workbench UI, responsive landing fixes), Phase C (RDL engine, SPC description, tests, CI, real engine evidence in the UI), Phase D (analysers, digest, proposal loop, worker, live generated level 1 benchmark and UI loop) and Phase E benchmark, licence, README, rate limit and secret scan |
