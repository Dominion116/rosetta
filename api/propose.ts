/**
 * POST /api/propose
 *
 * Stateless Vercel function. Receives a digest from the browser loop, asks a
 * language model for up to three description patches and returns them with the
 * model that served the call. The original files never reach this function, and
 * nothing here is logged or stored.
 *
 * Providers, tried in this order:
 * 1. FIREWORKS_API_KEY: Fireworks Nexus Auto (model "auto"), the primary.
 * 2. ANTHROPIC_API_KEY: Anthropic Messages API, model ANTHROPIC_MODEL
 *    (default claude-sonnet-5-5). A backup only: it is called when Nexus Auto
 *    cannot answer (unreachable, 5xx, rate limited or allowance used up), or
 *    when no Fireworks key is configured. An unusable Nexus reply is not a
 *    failure; it gets the normal repair attempt on Nexus.
 *
 * Keys live only in Vercel's environment and are never returned in a response
 * or written to a log. Model replies are not logged either.
 */
import { z } from "zod";

declare const process: { env: Record<string, string | undefined> };

const FIREWORKS_BASE =
  process.env.FIREWORKS_API_BASE ?? "https://api.fireworks.ai/inference/v1";
const MODEL = "auto";
const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";
const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-5-5";
// Models that accept server-side refusal fallbacks (fallbacks: "default").
const ANTHROPIC_FALLBACK_MODELS = /^claude-(sonnet-5-5|opus-5-5|opus-5|fable-5(-1|-2)?)$/;
const ANTHROPIC_FALLBACK_BETA = "server-side-fallback-2026-07-01";
const MAX_BODY_BYTES = 64 * 1024;
const MAX_OUTPUT_TOKENS = 4096;
const UPSTREAM_TIMEOUT_MS = 24_000;

const patchOpSchema = z.looseObject({
  op: z.enum(["replace", "retype", "split", "rename", "setDerived"]),
  target: z.string().max(200).optional(),
  name: z.string().max(200).optional(),
  unit: z.string().max(200).optional(),
  node: z.record(z.string(), z.unknown()).optional(),
  fields: z.array(z.record(z.string(), z.unknown())).max(200).optional(),
  derived: z.record(z.string(), z.unknown()).optional(),
});

const patchSchema = z.object({
  ops: z.array(patchOpSchema).min(1).max(50),
  reason: z.string().min(1).max(1000),
  findings: z.array(z.string().max(500)).max(20).default([]),
});

const modelOutputSchema = z.object({
  patches: z.array(patchSchema).min(1).max(3),
});

const proposeRequestSchema = z.object({
  runId: z.string().min(1).max(100),
  round: z.number().int().min(1).max(12),
  mode: z.enum(["structure", "naming"]),
  description: z.record(z.string(), z.unknown()),
  findings: z.array(z.record(z.string(), z.unknown())).max(40),
  excerpts: z
    .array(
      z.object({
        sample: z.number().int().min(0),
        offset: z.number().int().min(0),
        hex: z
          .string()
          .max(8192)
          .regex(/^[0-9a-fA-F]*$/, "hex must contain only hexadecimal digits"),
      }),
    )
    .max(16)
    .refine(
      (excerpts) => excerpts.reduce((sum, excerpt) => sum + excerpt.hex.length / 2, 0) <= 4096,
      { message: "excerpts exceed 4 KB in total" },
    ),
  anchors: z
    .array(
      z.object({
        sample: z.number().int().min(0),
        value: z.string().max(200),
        label: z.string().max(200).optional(),
        hits: z.array(z.number().int().min(0)).max(100),
      }),
    )
    .max(20),
  failures: z.array(z.record(z.string(), z.unknown())).max(5),
  note: z.string().max(500).optional(),
});

type ProposeRequest = z.infer<typeof proposeRequestSchema>;
type Patch = z.infer<typeof patchSchema>;

type ErrorCode =
  | "invalid_request"
  | "rate_limited"
  | "budget_exhausted"
  | "model_unavailable"
  | "bad_model_output";

function fail(status: number, code: ErrorCode, message: string, headers: Record<string, string> = {}): Response {
  return Response.json({ error: code, message }, { status, headers });
}

// Best-effort per-visitor limit. A stateless serverless instance keeps this in memory,
// so the real ceiling is still the provider's own allowance or spend limit.
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 40;
const rateBuckets = new Map<string, number[]>();

function visitorKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip") ?? request.headers.get("cf-connecting-ip") ?? "unknown";
}

function checkRateLimit(key: string, now = Date.now()): { ok: boolean; retryAfterSeconds?: number } {
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  let bucket = rateBuckets.get(key);
  if (!bucket) {
    bucket = [];
    rateBuckets.set(key, bucket);
  }
  while (bucket.length > 0 && (bucket[0] ?? 0) <= cutoff) bucket.shift();
  if (rateBuckets.size > 5000) {
    for (const [k, times] of rateBuckets) {
      if (times.length === 0 || (times[times.length - 1] ?? 0) <= cutoff) rateBuckets.delete(k);
    }
  }
  if (bucket.length >= RATE_LIMIT_MAX) {
    const oldest = bucket[0] ?? now;
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000)) };
  }
  bucket.push(now);
  return { ok: true };
}

const SYSTEM_PROMPT = [
  "You help Rosetta describe unknown binary file formats in RDL (Rosetta Description Language).",
  "You receive a digest: the current JSON description, analyser findings, short hex excerpts,",
  "known values and previous failures. Return a patch that explains more bytes or strengthens evidence.",
  "Reply with one JSON object only, no prose and no code fences:",
  '{"patches":[{"ops":[{"op":"replace","target":"body","fields":[ ...RDL nodes... ]}],"reason":"...","findings":["..."]}]}',
  "Patch ops: replace (replace a field with a list of RDL nodes, usually the unknown 'body' field),",
  "split (same as replace), retype (replace a field with {node: Node}), rename ({name, unit}),",
  "setDerived (set an int field's derived: {countOf|lengthOf|offsetOf|fileSize, add?}).",
  "RDL nodes (every field needs a name):",
  '- struct: {"type":"struct","fields":[...]}',
  '- int: {"type":"int","bits":8|16|32|64,"signed":bool,"scale":0.01,"unit":"°C","derived":{"countOf":"records"}}',
  '- float: {"type":"float","bits":32|64}',
  '- text: {"type":"text","encoding":"ascii|utf8|utf16le","length":N|"fieldName"|"toEnd"} or "zeroTerminated":true',
  '- const: {"type":"const","hex":"544C4F47"}',
  '- array: {"type":"array","count":N|"fieldName"|"toEnd","item":Node}',
  '- checksum: {"type":"checksum","algorithm":"crc32|adler32|crc16-ccitt-false|crc16-modbus|crc16-arc|sum8|xor8","from":"start","to":"fieldName"}',
  "For a trailing checksum, set to to the checksum field's own name (or the last data field before it).",
  '- time: {"type":"time","bits":32|64,"epoch":"unix-s|unix-ms|filetime|ole"}',
  '- unknown: {"type":"unknown","length":N|"toEnd"} ; pad: {"type":"pad","length":N|"toEnd"}',
  "The description must parse and rebuild every training file byte for byte. Cover every byte in order.",
  "Use derived fields for lengths/counts/offsets that the writer should recalculate. Use const for fixed magic bytes.",
  "Give 1 to 3 alternative patches. Never invent bytes that are not in the digest.",
].join("\n");

function buildUserMessage(request: ProposeRequest): string {
  const digest = {
    round: request.round,
    mode: request.mode,
    description: request.description,
    findings: request.findings,
    excerpts: request.excerpts,
    anchors: request.anchors,
    failures: request.failures,
    note: request.note,
  };
  const namingRule =
    request.mode === "naming"
      ? "\nThis is a naming pass: only rename operations are allowed."
      : "";
  return `Digest:\n${JSON.stringify(digest)}${namingRule}`;
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.indexOf("{");
    const end = unfenced.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1));
    }
    throw new Error("no JSON object found");
  }
}

function validateOutput(raw: unknown, mode: ProposeRequest["mode"]): Patch[] | null {
  const parsed = modelOutputSchema.safeParse(raw);
  if (!parsed.success) return null;
  const patches = parsed.data.patches;
  if (mode === "naming" && patches.some((patch) => patch.ops.some((op) => op.op !== "rename"))) {
    return null;
  }
  return patches;
}

type ChatTurn = { role: "user" | "assistant"; content: string };

type Provider =
  | { kind: "anthropic"; apiKey: string; model: string }
  | { kind: "fireworks"; apiKey: string };

type UpstreamResult =
  | {
      ok: true;
      content: string;
      model: string;
      usage: { input: number; output: number };
    }
  | { ok: false; response: Response };

const UNREACHABLE = "The model could not be reached. The analysers still work; try again in a moment.";
const NO_ANSWER = "The model did not answer. The analysers still work; try again in a moment.";
const UNREADABLE = "The model returned a reply Rosetta could not read.";
const BUSY = "The model is busy right now. Wait a few seconds and try again.";
const BUDGET =
  "The model budget for this run is used up. Your best result so far is kept and can still be exported.";

function unavailable(message: string, status = 502): UpstreamResult {
  return { ok: false, response: fail(status, "model_unavailable", message) };
}

// Nexus Auto first; Anthropic only as the backup.
function pickProviders(): Provider[] {
  const providers: Provider[] = [];
  const fireworksKey = process.env.FIREWORKS_API_KEY;
  if (fireworksKey) providers.push({ kind: "fireworks", apiKey: fireworksKey });
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (anthropicKey) {
    const model = process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_ANTHROPIC_MODEL;
    providers.push({ kind: "anthropic", apiKey: anthropicKey, model });
  }
  return providers;
}

function callProvider(provider: Provider, system: string, turns: ChatTurn[]): Promise<UpstreamResult> {
  return provider.kind === "anthropic"
    ? callAnthropic(provider.apiKey, provider.model, system, turns)
    : callFireworks(provider.apiKey, system, turns);
}

/**
 * Tries the providers in order, starting at `from`, and moves on only when a call
 * fails outright. Returns the index of the provider that answered, so a repair
 * attempt goes to the same one. If every provider fails, the last error is returned.
 */
async function callUpstream(
  providers: Provider[],
  from: number,
  system: string,
  turns: ChatTurn[],
): Promise<UpstreamResult & { index: number }> {
  let last: UpstreamResult & { index: number } = { ...unavailable(NO_ANSWER), index: from };
  for (let index = from; index < providers.length; index++) {
    const provider = providers[index];
    if (!provider) continue;
    const result = await callProvider(provider, system, turns);
    last = { ...result, index };
    if (result.ok) return last;
  }
  return last;
}

/* ---------------- Fireworks Nexus Auto (OpenAI-compatible) ---------------- */

async function callFireworks(apiKey: string, system: string, turns: ChatTurn[]): Promise<UpstreamResult> {
  let upstream: Response;
  try {
    upstream = await fetch(`${FIREWORKS_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "system", content: system }, ...turns],
        max_tokens: MAX_OUTPUT_TOKENS,
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch {
    return unavailable(UNREACHABLE, 503);
  }

  if (!upstream.ok) {
    if (upstream.status === 429) {
      return { ok: false, response: fail(429, "rate_limited", BUSY) };
    }
    if (upstream.status === 402 || upstream.status === 403) {
      return { ok: false, response: fail(402, "budget_exhausted", BUDGET) };
    }
    return unavailable(NO_ANSWER);
  }

  let body: unknown;
  try {
    body = await upstream.json();
  } catch {
    return unavailable(UNREADABLE);
  }

  const data = body as {
    model?: unknown;
    choices?: { message?: { content?: unknown } }[];
    usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
  };
  // An empty reply is treated like unusable output: POST gives it one repair attempt.
  const content = typeof data.choices?.[0]?.message?.content === "string" ? (data.choices[0]?.message?.content as string) : "";

  return {
    ok: true,
    content,
    model: typeof data.model === "string" && data.model ? data.model : "unknown",
    usage: {
      input: typeof data.usage?.prompt_tokens === "number" ? data.usage.prompt_tokens : 0,
      output:
        typeof data.usage?.completion_tokens === "number"
          ? data.usage.completion_tokens
          : 0,
    },
  };
}

/* ---------------- Anthropic Messages API ---------------- */

async function callAnthropic(
  apiKey: string,
  model: string,
  system: string,
  turns: ChatTurn[],
): Promise<UpstreamResult> {
  // The Messages API rejects empty text turns, so an empty earlier reply is dropped;
  // consecutive user turns are then merged by the API into one.
  const messages = turns.filter((turn) => turn.content.length > 0);
  const useFallbacks = ANTHROPIC_FALLBACK_MODELS.test(model);
  const headers: Record<string, string> = {
    "x-api-key": apiKey,
    "anthropic-version": ANTHROPIC_VERSION,
    "content-type": "application/json",
  };
  if (useFallbacks) headers["anthropic-beta"] = ANTHROPIC_FALLBACK_BETA;

  let upstream: Response;
  try {
    upstream = await fetch(ANTHROPIC_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        max_tokens: MAX_OUTPUT_TOKENS,
        system,
        messages,
        // Low effort keeps thinking short so the JSON reply fits the output cap and timeout.
        output_config: { effort: "low" },
        ...(useFallbacks ? { fallbacks: "default" } : {}),
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch {
    return unavailable(UNREACHABLE, 503);
  }

  if (!upstream.ok) return { ok: false, response: await mapAnthropicError(upstream) };

  let body: unknown;
  try {
    body = await upstream.json();
  } catch {
    return unavailable(UNREADABLE);
  }

  const data = body as {
    model?: unknown;
    stop_reason?: unknown;
    content?: { type?: unknown; text?: unknown }[];
    usage?: { input_tokens?: unknown; output_tokens?: unknown };
  };
  // Only text blocks carry the answer; thinking blocks are skipped. A refusal or an
  // empty reply is treated like unusable output and gets the one repair attempt.
  const content =
    data.stop_reason === "refusal" || !Array.isArray(data.content)
      ? ""
      : data.content
          .filter((block) => block.type === "text" && typeof block.text === "string")
          .map((block) => block.text as string)
          .join("");

  return {
    ok: true,
    content,
    // The served model, which can differ from the requested one after a fallback.
    model: typeof data.model === "string" && data.model ? data.model : model,
    usage: {
      input: typeof data.usage?.input_tokens === "number" ? data.usage.input_tokens : 0,
      output: typeof data.usage?.output_tokens === "number" ? data.usage.output_tokens : 0,
    },
  };
}

async function mapAnthropicError(upstream: Response): Promise<Response> {
  if (upstream.status === 429) return fail(429, "rate_limited", BUSY);
  let message = "";
  try {
    const body = (await upstream.json()) as { error?: { message?: unknown } };
    if (typeof body.error?.message === "string") message = body.error.message;
  } catch {
    // Unreadable error body: fall through to the status mapping below.
  }
  if (/credit balance/i.test(message)) return fail(402, "budget_exhausted", BUDGET);
  // 401, 403, 5xx, 529 and anything else: the run stops and offers the recorded run.
  return fail(502, "model_unavailable", NO_ANSWER);
}

/* ---------------- Handler ---------------- */

export async function POST(request: Request): Promise<Response> {
  const started = performance.now();

  const limit = checkRateLimit(visitorKey(request));
  if (!limit.ok) {
    return fail(
      429,
      "rate_limited",
      "Too many requests from this address. Wait a few minutes and try again.",
      { "Retry-After": String(limit.retryAfterSeconds ?? 60) },
    );
  }

  const providers = pickProviders();
  if (providers.length === 0) {
    return fail(
      503,
      "model_unavailable",
      "The model is not configured on the server yet. The analysers still work.",
    );
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return fail(400, "invalid_request", "The request body could not be read.");
  }
  if (rawBody.length > MAX_BODY_BYTES) {
    return fail(400, "invalid_request", "The request is too large.");
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return fail(400, "invalid_request", "The request body must be valid JSON.");
  }

  const parsed = proposeRequestSchema.safeParse(json);
  if (!parsed.success) {
    return fail(
      400,
      "invalid_request",
      "The request is missing required fields or contains values outside the allowed limits.",
    );
  }
  const proposeRequest = parsed.data;

  const turns: ChatTurn[] = [{ role: "user", content: buildUserMessage(proposeRequest) }];

  const first = await callUpstream(providers, 0, SYSTEM_PROMPT, turns);
  if (!first.ok) return first.response;

  let usage = first.usage;
  let content = first.content;
  let model = first.model;
  let patches: Patch[] | null = null;

  try {
    patches = validateOutput(extractJson(content), proposeRequest.mode);
  } catch {
    patches = null;
  }

  if (!patches) {
    // One repair attempt, as allowed by PRD 11.2. The reply is not logged.
    // It goes to the provider that answered, and falls back only if that call fails outright.
    const repair = await callUpstream(providers, first.index, SYSTEM_PROMPT, [
      ...turns,
      { role: "assistant", content },
      {
        role: "user",
        content:
          'That reply was not valid. Return only the JSON object shaped as {"patches":[...]} with valid op names and no code fences.',
      },
    ]);
    if (!repair.ok) return repair.response;
    usage = {
      input: usage.input + repair.usage.input,
      output: usage.output + repair.usage.output,
    };
    content = repair.content;
    model = repair.model;
    try {
      patches = validateOutput(extractJson(content), proposeRequest.mode);
    } catch {
      patches = null;
    }
  }

  if (!patches) {
    return fail(
      422,
      "bad_model_output",
      "The model did not return a usable patch. The current description is unchanged; try again.",
    );
  }

  const ms = Math.round(performance.now() - started);
  return Response.json({ patches, model, usage, ms });
}
