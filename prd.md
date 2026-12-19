# Rosetta: Product Requirements

**Unknown file formats, decoded and proven.**

| | |
|---|---|
| Event | Fireworks Ultra-fast Buildathon, 14 to 20 December 2026 |
| Track | Indie |
| Model option | Open + closed (recommended, see [17](#17-open-decisions)) |
| Submissions close | Monday 21 December 2026, 07:59 UTC (Sunday 20 December, 11:59 PM Pacific) |
| Our own deadline | Sunday 20 December, 18:00 UTC |
| Written | 16 December 2026 |
| Status | Draft for approval. No code exists yet. |

---

## 1. Summary

Drop in a few files from a machine or program that nobody can read any more. Rosetta works out how the format is laid out, shows the evidence for every byte, and gives you the data as a table plus a format description you can reuse.

The language model proposes the structure. It never decides whether the structure is right. Ordinary code does that, by taking each file apart, rebuilding it from the decoded fields and comparing the result with the original, byte by byte.

**The moment people remember:** a file shown as a wall of red bytes turns green region by region, and the last line reads `Rebuilt 5 of 5 files exactly. 0 bytes unexplained.`

## 2. The problem

Labs, clinics, factories and hobbyists hold years of data in files that only one program could open. The vendor closes, the licence expires or the old PC dies, and the data is still there but unreadable.

- A study of hard drives attached to instruments in a university teaching lab found that 62 percent of the experimental data files were in proprietary formats ([Ferguson, Journal of eScience Librarianship](https://publishing.escholarship.umassmed.edu/jeslib/article/id/387)).
- Interviews with 23 data recovery practitioners name proprietary and obsolete formats as a central challenge ([University of Illinois](https://experts.illinois.edu/en/publications/garbage-bags-full-of-files-exploring-sociotechnical-perceptions-o/)).

Today the choices are poor:

| Option | Why it falls short |
|---|---|
| Reverse engineer by hand with a hex editor | Slow, and needs a rare skill |
| Paste bytes into a chatbot | Gives a confident answer with no way to tell whether it is true |
| Kaitai Struct, ImHex, 010 Editor | Excellent once you know the format. Somebody still has to work it out |
| BinaryInferno and similar research tools | Infer message fields statistically, mainly for network protocols, without naming what the fields mean |

## 3. Who it is for

1. **The scientist with old instrument files (primary).** Has 5 to 500 files from one instrument, and often remembers or has printed some of the values in them. Wants a CSV. Cannot read hex.
2. **The tinkerer.** Wants the format of a game save, a synthesiser patch or a data logger. Reads hex, and wants a reusable description.
3. **The archivist or data recovery specialist.** Needs a written record of how the data was interpreted and how sure that interpretation is.

## 4. Goals and non-goals

### Goals

- **G1.** Decode small, uncompressed, record-style binary formats from 3 to 10 sample files.
- **G2.** Show the evidence for every byte, and never present a guess as a fact.
- **G3.** Let a person who knows a few real values from the files use them to steer and confirm the result.
- **G4.** Export the data (CSV, JSON) and the format (Kaitai `.ksy`).
- **G5.** Work end to end on a public URL that a judge can use without an account.

### Non-goals for the buildathon

- Encrypted files, or any attempt to break encryption, licensing or copy protection.
- Decompressing unknown payloads. Rosetta detects likely compression, says so and stops at its border.
- Executables, firmware and network captures.
- Files over 1 MB, accounts, saved projects and teams.
- Opening the result in the original vendor software.

## 5. The central idea: what counts as proof

This is the most important section. A weak definition here would make the whole product dishonest.

**Rebuilding a file exactly is not enough.** A description that says "this file is 4,096 unknown bytes" also rebuilds it perfectly. So exact rebuilding is the *entry condition*, and the real measure is how much of the file has been explained, and by what evidence.

### 5.1 The invariant

Every accepted description must parse and exactly rebuild every training sample. The starting description is one block of unknown bytes, which satisfies this trivially. Each step may only replace unknown bytes with explained ones, or strengthen evidence. The rebuild never breaks on the way.

**Derived fields are recalculated, not copied.** Lengths, counts, offsets and checksums are left out of the decoded data and worked out again by the writer. If Rosetta says a field is a record count and it is wrong, the rebuilt file differs and the proposal is rejected.

### 5.2 Evidence levels

| Level | Name | Display | Rule |
|---|---|---|---|
| E3 | **Proven** | Green, solid | A derived field recalculated correctly in every sample, with at least two different values across samples. Or a checksum that matches in at least two different samples. |
| E2 | **Anchored** | Blue, dotted edge | A decoded value equals a value the user supplied from outside the file. |
| E1 | **Consistent** | Amber, striped | Parses in every sample and passes a plausibility test, with no independent confirmation. Constants belong here. |
| E0 | **Unexplained** | Red, crosshatch | Everything else. |

### 5.3 Rules against cheating

1. A raw `bytes` field is always E0, even when its length is known. It is shown as "located, not decoded".
2. A run of more than 16 plain `u8` values with no anchor and no relation is E0. Otherwise any file could be "explained" as a list of small numbers.
3. A relation that has the same value in every sample is E1. It might be a coincidence.
4. Descriptions may not branch on a specific sample or file size.
5. Constants longer than 16 bytes are E0 unless they are readable text.
6. When two types fit equally well, such as one `u32` or two `u16`, the field is marked **ambiguous** and both readings are listed.

### 5.4 The held-out test

With four or more samples, one is held back. It is never shown to the model or the analysers and is only opened when the search ends. Passing means it parses, rebuilds exactly and has no more unexplained bytes than the training average plus 5 percentage points. With three samples there is no held-out test, and the report says so.

### 5.5 The headline

The result always shows four figures together, never one alone:

> Rebuilt exactly: **5 / 5** · Held-out file: **passed** · Unexplained: **0%** · Proven or anchored: **61%**

The word "decoded" may be used only when unexplained is 0 percent and the held-out test passes. Otherwise the wording is "partly decoded".

## 6. How it works

```
 samples ──► 1 Analyse ──► 2 Propose ──► 3 Check ──► 4 Keep or reject ──┐
                 (code)      (Nexus Auto)   (code)        (code)           │
                               ▲                                           │
                               └──── counterexamples and what is left ◄────┘
                                                  │
                                                  ▼
                               5 Held-out test ──► 6 Name and export
```

### 6.1 Analysers (plain code)

| Analyser | Finds |
|---|---|
| Alignment | Common prefix and suffix, bytes that are constant or vary by offset |
| Strings | ASCII, UTF-8 and UTF-16 runs, fixed-width or zero-terminated |
| Size relations | Integers equal to file size, bytes remaining or a simple function of them |
| Record period | Repeating record length, by autocorrelation and column variance |
| Counts | Integers equal to the number of records |
| Offsets | Integers that point at region borders inside the file |
| Checksums | CRC-32, Adler-32, CRC-16 (CCITT-FALSE, MODBUS, ARC), 8-bit sum, 8-bit XOR over likely ranges |
| Number types | Plausible `f32`, `f64` and integer columns, by smoothness and range, in both byte orders |
| Timestamps | Unix seconds and milliseconds, Windows FILETIME, OLE dates, in a believable year range |
| Entropy | Regions likely to be compressed or encrypted, plus known compression signatures |
| **Anchor search** | Every place a user's known value could be stored, across types, byte orders and common scales (1, 0.1, 0.01, 0.001) |

Every finding has an id, a byte range, its evidence and a false-positive estimate. Anchor search is likely to be the strongest signal, because finding three known temperatures at equal spacing nearly settles the record layout.

### 6.2 What the model does

Nexus Auto receives a **digest**, not whole files: the findings, the current description, short hex excerpts of unexplained regions, the user's notes and the last failures. It returns a patch to the description with a reason for each change.

It is needed for what statistics cannot do:

- combining weak findings into one layout
- guessing that a block is a header, a calibration table or a footer
- recognising conventions, such as a count placed before records
- naming fields and units from context ("these move together like temperature and humidity")
- choosing the one question to the user that would settle most of what is left

### 6.3 The loop

1. Start with one unknown block.
2. Ask for up to three alternative patches.
3. Validate each against the schema. Invalid output gets one repair attempt.
4. Parse and rebuild all training samples. Any mismatch rejects the patch and produces a counterexample: sample, offset, expected bytes, actual bytes and the field responsible.
5. Score the survivors and keep the best one if it beats the current description.
6. Stop when nothing is unexplained, after 12 rounds, after 3 rounds without progress, or when the run budget is used.
7. Run the held-out test, then a final naming pass that may change names and units only.

### 6.4 Score

For each byte: E0 = 0, E1 = 1, E2 = 2, E3 = 3.

```
score = average byte points over the training samples
        − 0.002 × number of nodes in the description
```

A patch is kept only if the score rises by at least 0.001 and the invariant holds. The node penalty favours the simpler of two descriptions that explain the same bytes. These constants are starting values, to be tuned on development formats only and never on the benchmark's test formats.

## 7. The description format (RDL)

Rosetta uses its own small JSON description internally and exports to Kaitai. The reason is practical: Kaitai Struct 0.11 can write files only in Java and Python, and exact rebuilding in the browser needs a writer in JavaScript.

### 7.1 Node types

| Node | Purpose |
|---|---|
| `struct` | Ordered named fields |
| `int` | 8, 16, 32 or 64 bits, signed or unsigned, little or big endian, optional `scale` and `offset` |
| `float` | 32 or 64 bits |
| `text` | `ascii`, `utf8`, `utf16le`; fixed, length-prefixed or zero-terminated; records its padding byte |
| `const` | Exact bytes |
| `array` | Item plus count: a literal, an expression or "to the end" |
| `switch` | Chooses a struct by an earlier field's value |
| `checksum` | Algorithm, byte range and encoding |
| `time` | Integer or float with a known epoch |
| `unknown` | Unexplained bytes with a length |

`derived` on an integer says it is calculated: `lengthOf`, `countOf`, `offsetOf` or `fileSize`, with an optional constant added.

Expressions allow integer literals, references to earlier fields and `+ - *` only. There is no `eval` and no code generation inside the app.

### 7.2 Example

```json
{
  "rdl": 1,
  "endian": "le",
  "root": { "type": "struct", "fields": [
    { "name": "magic",   "type": "const", "hex": "544c4f47" },
    { "name": "version", "type": "int", "bits": 16 },
    { "name": "count",   "type": "int", "bits": 16, "derived": { "countOf": "readings" } },
    { "name": "nameLen", "type": "int", "bits": 8,  "derived": { "lengthOf": "device" } },
    { "name": "device",  "type": "text", "encoding": "ascii", "length": "nameLen" },
    { "name": "readings", "type": "array", "count": "count", "item": {
      "type": "struct", "fields": [
        { "name": "time",        "type": "time", "bits": 32, "epoch": "unix-s" },
        { "name": "temperature", "type": "int", "bits": 16, "signed": true, "scale": 0.01, "unit": "°C" },
        { "name": "humidity",    "type": "int", "bits": 8, "unit": "%" }
      ] } },
    { "name": "crc", "type": "checksum", "algorithm": "crc32", "from": "start", "to": "crc" }
  ] }
}
```

### 7.3 Exactness details the engine must handle

- Scaled values keep the raw integer. The scaled number is for display only.
- Floats keep their raw bits, so NaN payloads and negative zero survive.
- 64-bit integers use `BigInt`.
- Text that does not decode cleanly fails the parse. It is never replaced with `�`.
- Padding that is not uniform stays `unknown`.
- A `switch` value with no matching case fails with a clear error.

## 8. Features

**P0** is required to submit. **P1** is done only when every P0 item passes. **P2** is not for this event.

### P0

| ID | Feature | Accepted when |
|---|---|---|
| F1 | Add 3 to 10 files by drop or picker, up to 1 MB each | Wrong counts, empty files, oversized files and exact duplicates each give a clear message. Files stay in the browser. |
| F2 | Known values: type a value, choose the file, add an optional label | "23.4 in file 2" is searched across types and scales, and hits are highlighted |
| F3 | Analysers from 6.1 running in a Web Worker | The page stays responsive with ten 1 MB files |
| F4 | RDL engine: parse, rebuild, evidence map, score | All engine tests in 13.1 pass |
| F5 | Proposal loop through Nexus Auto | Runs, can be stopped at any time, and keeps the best description so far |
| F6 | Live workbench (section 9) | Every accepted and rejected step is visible, with its reason |
| F7 | Result with the four figures from 5.5 | Wording follows the rules in 5.5 |
| F8 | Export CSV, JSON and `.ksy` | CSV opens in a spreadsheet. The `.ksy` compiles and reads the samples in CI. |
| F9 | "Try an example" with three sets | A judge reaches a result in two clicks, with no account |
| F10 | Model trail | Each round shows the model that served it, its token use and time |

### P1

| ID | Feature |
|---|---|
| F11 | Manual editing: click a field to rename it, change its type or reject it, with an immediate recheck |
| F12 | "Best next question": the one fact from the user that would explain the most bytes |
| F13 | Change a value and download a rebuilt file with correct lengths and checksums |
| F14 | A standalone HTML proof report |
| F15 | Batch convert: apply a finished description to up to 500 files |

### P2

Decompression, bit fields, files over 1 MB, a public library of formats, a command line tool and shared projects.

## 9. Interface

### 9.1 Concept

The Rosetta Stone carries one text in three scripts. The workbench has the same three registers, stacked and always aligned:

1. **Bytes:** the raw file in hex
2. **Structure:** the fields, drawn as blocks over those bytes
3. **Meaning:** the decoded values, as a table or chart

Pointing at anything in one register lights up the same thing in the other two. That link is the whole interface.

### 9.2 Screens

**Start.** A headline, a drop area, three example sets and one sentence on privacy. No separate marketing page.

**Prepare.** The file list, known values and an optional note ("from a 1998 weather logger"). It shows exactly what will be sent to the model before the run begins.

**Workbench.**

```
┌──────────────────────────────────────────────────────────────┐
│ Rebuilt 5/5 · Held-out waiting · Unexplained 34% · Proven 41% │
├──────────┬───────────────────────────────────────────────────┤
│ file 1   │ BYTES      54 4C 4F 47 02 00 0C 00 05 …            │
│ file 2   │ STRUCTURE  [magic][version][count]…                │
│ file 3   │ MEANING    time 08:15  temperature 23.41 °C        │
│ (maps)   │                                                    │
├──────────┴───────────────────────────────────────────────────┤
│ Round 4  ✕ record of 8 bytes   differs at 0x2F in file 3      │
│ Round 5  ✓ record of 7 bytes   34% → 9% unexplained           │
└──────────────────────────────────────────────────────────────┘
```

**Result.** The four figures, the table, a chart when there is a numeric series, the list of weak or ambiguous fields, and exports.

### 9.3 Design rules

- Pale stone background and dark ink, with colour reserved for evidence levels. No purple gradients, glass panels or sparkle icons.
- A monospaced face for bytes and a readable text face for everything else.
- Evidence is never shown by colour alone. Each level also has the pattern from 5.2 and a text label.
- The change from red to green animates once, when a patch is accepted. With `prefers-reduced-motion` it changes instantly.
- The hex view is virtualised and fully usable by keyboard. Contrast meets WCAG 2.2 AA.
- Simple words. "Rebuilt exactly" rather than "round-trip invariant satisfied".
- Desktop first. On a phone, the examples and results must be readable.

### 9.4 States that must be designed

| State | What the user sees |
|---|---|
| No progress | What was explained, what was tried, and which extra file or value would help most |
| Likely compressed or encrypted | The region's borders and a plain statement that Rosetta stops there |
| Files look unrelated | Which file differs from the rest, and an option to remove it |
| Model unavailable | Analysers still work. A recorded run of the example is offered, clearly labelled **Recorded run** |
| Budget used up | Best result so far, with exports still available |

## 10. Architecture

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

The loop runs in the browser and the server is stateless. That avoids function time limits, keeps files on the user's machine and needs no database.

### 10.1 Stack

| Part | Choice | Reason |
|---|---|---|
| App | Vite 8.3, React 19.3, TypeScript 5.9 | Already installed in sibling projects |
| Validation | zod 4.6 | Same |
| Tests | vitest 4.1 | Same |
| Hosting | Vercel, static site plus one function | Simple, with a public URL from day one |
| Engine | TypeScript with no runtime dependencies | Can be tested and reused alone |
| Kaitai compiler 0.11 | **Development and CI only** | It is licensed GPL-3.0-or-later, so it must not ship in our bundle |

### 10.2 Folders

```
rosetta/
  prd.md  README.md  LICENSE
  api/propose.ts
  src/engine/     rdl.ts  parse.ts  write.ts  evidence.ts  score.ts  checksums.ts
  src/analyse/    one file per analyser
  src/loop/       controller.ts  digest.ts  patch.ts
  src/export/     ksy.ts  csv.ts  json.ts
  src/ui/
  src/worker.ts
  bench/          generators, formats, results
  examples/       sample sets with their sources and licences
  docs/nexus.md   how Nexus was used, kept daily
```

### 10.3 `POST /api/propose`

Request:

```ts
{
  runId: string
  round: number                 // 1 to 12
  mode: "structure" | "naming"
  description: Rdl
  findings: Finding[]           // at most 40
  excerpts: { sample: number; offset: number; hex: string }[]  // at most 4 KB in total
  anchors: { sample: number; value: string; label?: string; hits: number[] }[]
  failures: Counterexample[]    // at most 5
  note?: string                 // at most 500 characters
}
```

Response:

```ts
{
  patches: { ops: PatchOp[]; reason: string; findings: string[] }[]   // 1 to 3
  model: string                 // as reported by the API
  usage: { input: number; output: number }
  ms: number
}
```

`PatchOp` is one of `replace` (an unknown block with fields), `retype`, `split`, `rename` or `setDerived`. In `naming` mode the server rejects everything except `rename` and unit changes.

Errors are `invalid_request`, `rate_limited`, `budget_exhausted`, `model_unavailable` and `bad_model_output`. Each has a message written for users.

## 11. Nexus

Nexus is used in two separate places, and they have separate accounts and billing.

### 11.1 Building Rosetta

- Rosetta's code is written with a coding agent connected to Nexus, using Nexus Auto. **This starts with the first line of code.**
- Setup on Windows: run the installer from **Git Bash**, not PowerShell. Then `nexus login`, `nexus claude` and `nexus claude status`. Node 22 or later is required.
- `nexus claude usage` shows tokens and cost per session. Dashboard screenshots are taken daily and kept out of the repository until redacted.
- `docs/nexus.md` records, each day, which tasks went through Nexus, which models served them and what changed as a result.

### 11.2 Inside Rosetta

- The server calls `https://api.fireworks.ai/inference/v1` with the model `auto` and a Fireworks **platform** key (`fw_…`). The reply's `model` field feeds the model trail.
- **The buildathon's Nexus pass may not pay for this.** Nexus and the Fireworks platform have separate accounts and billing, and the documentation does not say that a plan covers calls made by an app. This must be checked in Phase 0.
- Structured output, streaming and image input are not documented for `auto`, so Rosetta does not rely on them. It asks for JSON, validates it with zod and allows one repair.
- No model can be pinned on Pro or Team plans, so prompts must work on whichever model answers.
- With no Anthropic or OpenAI credential attached, `auto` uses Fireworks' open models.

### 11.3 Showing that it matters

The benchmark runs Rosetta twice: once with the analysers and fixed rules alone, and once with Nexus Auto. The difference is reported in the README, whatever it turns out to be.

## 12. Security, privacy and cost

- **Files stay in the browser.** Short excerpts do leave it: at most 4 KB per round, with the findings, names and notes. The interface says this in those words and shows the content. It must never claim that nothing is sent.
- The server stores nothing and does not log excerpts, notes or prompts.
- **Text inside files is untrusted.** A file could contain instructions aimed at the model. Model output can only be a validated patch, with no tools, code or URLs, so the worst outcome is a bad proposal that the checker rejects.
- The engine has hard limits: 1 MB per file, 100,000 array items, nesting depth of 8 and 2 seconds per parse. A hostile description cannot freeze the page.
- CSV export neutralises cells that begin with `=`, `+`, `-` or `@`, except for plain numbers.
- The API key lives only in Vercel's environment settings.
- **Cost:** 12 rounds per run and a cap on output tokens. Limits per address are best effort on a stateless server, so the real ceiling is a small prepaid balance or spending cap on the Fireworks account.
- Users confirm that they have the right to examine their files. Rosetta does not bypass protection.

## 13. Quality

### 13.1 Engine tests

- For generated descriptions and data, `parse(write(data))` returns the data and `write(parse(file))` returns the file.
- Each derived field type is tested with a deliberately wrong relation, which must be rejected.
- Checksums match published test vectors.
- Each rule in 5.3 has a test that tries to cheat and fails.
- Truncated, empty and random files produce errors, never crashes or endless loops.

### 13.2 Benchmark

Well-known formats such as WAV or BMP prove little, because models have seen them. The benchmark therefore uses **formats invented for this project** by a seeded generator, with the true description known.

- 6 development formats for tuning, and 12 test formats that are not looked at until the settings are frozen.
- Three levels: fixed records; variable header with strings and counts; offsets, record variants and checksums.
- Five samples per format, with one held out.

| Measure | Target |
|---|---|
| Accepted descriptions that rebuild every training file | 100% (this is an invariant) |
| Level 1 formats with correct field borders | 4 of 4 |
| Level 2 | 3 of 4 |
| Level 3 | 1 of 4 |
| Fields labelled Proven that are actually wrong | **0** |
| Median time for a run | Under 90 seconds |

The fifth row matters most. If it is not zero, the evidence rules change before anything else does. The README publishes the real results, including failures.

### 13.3 A real file

The video needs real input, so one example set must come from a real device or program. It needs:

- at least 5 files, each under 1 MB and not compressed
- a licence that allows us to share them
- an independent way to check the answer, such as a vendor export, documentation or an open source reader

It must be chosen by the end of 17 December. If none is found in time, record data on a device we own. An invented format must never be presented as a real one.

## 14. Plan

One phase at a time, with a stop for approval after each.

| Phase | Date | Work | Finished when |
|---|---|---|---|
| **0. Setup** | 16 Dec | Connect Nexus to the coding agent. Make one `auto` call with a platform key. Create the public repository. Deploy an empty page. | Nexus usage shows on the dashboard, and the cost question in 11.2 is answered |
| **1. Engine** | 17 Dec | RDL, parser, writer, evidence, score, checksums. Choose the real file. | Engine tests pass, and a handwritten description rebuilds an example |
| **2. Analysis and loop** | 18 Dec | Analysers, digest, API, controller, first 6 formats | One level 2 format is decoded from start to finish without help |
| **3. Workbench** | 19 Dec | Three registers, rounds, result, exports, examples | A new person completes an example unaided on the public URL |
| **4. Proof** | 20 Dec, morning | Freeze settings, run the benchmark, fix defects, write the README | Results published, and all P0 items accepted |
| **5. Submit** | 20 Dec, afternoon | Record the video, redact screenshots, submit | Submitted by 18:00 UTC |

### What gets cut, in order

1. All P1 features
2. `switch` and offsets, which means dropping level 3
3. The chart
4. Phone layout, beyond being readable

**Never cut:** the evidence rules, the held-out test, the real file and the public URL.

**Checkpoint at the end of 18 December:** if the loop cannot decode a level 1 format alone, change the product to an assisted workbench, where the user accepts each step and the checker still proves it. The engine, interface and story all survive that change.

### Working rules on this computer

- Before downloading packages, reuse copies from sibling projects, with their full dependency trees.
- Builds run on Vercel. Tests and the benchmark run in GitHub Actions, unless the owner agrees to run them locally.

## 15. Submission

### 15.1 Checklist

- [ ] Project overview: user, problem, approach
- [ ] Public GitHub repository with a licence
- [ ] Working public URL, kept online through judging
- [ ] Video on HackerSquad with a **human voice**. An AI voiceover makes the entry ineligible.
- [ ] Builder, track, coding agent and Nexus model option
- [ ] Redacted Nexus dashboard screenshot showing models, usage and estimated savings
- [ ] How Nexus contributed to the result
- [ ] AI assistance disclosed, including that this PRD was drafted with Claude before Nexus was connected
- [ ] Third-party code and sample files credited

### 15.2 Video outline

The official length is not published yet, so aim for under three minutes.

1. **The problem (20 s).** A real file nobody can open. "The data is in there. The software is gone."
2. **The demo (80 s).** Drop the files, type one known value and start. Show one proposal being **rejected** with the exact byte that failed. Then red gives way until the held-out file passes. Open the CSV.
3. **How it was designed (40 s).** The model proposes and code proves. Show the cheat that rule 1 stops.
4. **Nexus (30 s).** What it built, and the model trail inside the app. "My favourite feature about Fireworks Nexus is…"
5. **Close (10 s).** Benchmark results, including what it could not do.

## 16. Risks

| Risk | Likelihood | Response |
|---|---|---|
| The model cannot assemble layouts reliably | Medium | Analysers carry simple formats. Known values narrow the search. Assisted mode is the fallback. |
| App calls use the Nexus Pro allowance | Medium | In practice the Nexus Pro key in Vercel's `FIREWORKS_API_KEY` works for app calls and draws on the same Nexus Pro allowance as the coding agent; Fireworks has not approved this use. Keep the rate limit, output cap and recorded runs in case the allowance runs out. |
| A coincidence is labelled Proven | Medium | Two different values required, plus the held-out test and the zero target in 13.2 |
| Included Nexus usage runs out, which pauses requests | Medium | Keep context small. The organisers offer usage resets through their challenges. |
| No suitable real file | Medium | Decide by 17 December, or record our own |
| Too much scope for the days left | High | Cut list and checkpoint in section 14 |
| Similar entry appears | Low | No similar public entry was found on 16 December. Check again before submitting. |

## 17. Open decisions

| # | Question | Recommendation |
|---|---|---|
| D1 | Open + closed, or open-weight only? | **Open + closed.** The rules do not say whether closed models may be used elsewhere in an open-only entry, and this PRD was drafted with Claude. Ask on Discord before choosing open-only. |
| D2 | Which real file? | One from a device you own, if possible. It avoids licence questions and makes a better story. |
| D3 | May light engine tests run on this computer? | Default is no, and GitHub Actions runs them |
| D4 | Final name | "Rosetta" is used by many products. Fine as a working title, but a distinct name would be easier to find. |
| D5 | Licence | MIT |
| D6 | Budget for app calls | The key in Vercel's `FIREWORKS_API_KEY` is a Nexus Pro key from the buildathon pass, not a platform key; app calls worked on it in practice and draw on the same Nexus Pro allowance as the coding agent (Fireworks has not approved this use). Keep the per-visitor rate limit, output cap and recorded runs. |

## 18. Sources

- [Buildathon rules](https://ultra-fast-buildathon.fireworks.ai/rules) and [what to submit](https://ultra-fast-buildathon.fireworks.ai/what-to-submit)
- [Nexus APIs and SDKs](https://docs.fireworks.ai/nexus/apis-and-sdks), [plans](https://docs.fireworks.ai/nexus/plans) and [Claude Code setup](https://docs.fireworks.ai/nexus/harnesses/claude-code)
- [Kaitai Struct 0.11 release](https://kaitai.io/news/2025/09/07/kaitai-struct-v0.11-released.html) and [serialization guide](https://doc.kaitai.io/serialization.html)
- [BinaryInferno, NDSS 2023](https://www.ndss-symposium.org/wp-content/uploads/2023-131-paper.pdf)

The two studies in section 2 were read as search extracts, so open the originals before quoting them in the submission.
