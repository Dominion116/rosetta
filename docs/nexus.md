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

**Cost question (PRD 11.2).** Answered from the Fireworks Nexus documentation
and the plans page: Nexus and the Fireworks platform use separate accounts and
billing. A Fireworks platform key (`fw_...`) does not carry a Nexus plan, and
Nexus Pro included usage counts turns that run through the Nexus harnesses,
not calls an application makes with a platform key. Calls from `api/propose`
are therefore billed to the Fireworks platform account and are not covered by
the Nexus Pass. The platform account needs its own small balance or spending
cap.

## Model trail

| Date | Session | Model reported | What it did |
|---|---|---|---|
| 19 Dec 2026 | `80ab4c60` | `deepseek-v4p1-flash-1214-ultrafast` (all calls) | Phase A: `api/propose.ts`, `docs/nexus.md`, Vercel deploy and live test call |
