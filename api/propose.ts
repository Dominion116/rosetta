/**
 * POST /api/propose
 *
 * Stateless Vercel function. Receives a digest from the browser loop, asks
 * Nexus Auto (Fireworks model "auto") for up to three description patches and
 * returns them with the model that served the call. The original files never
 * reach this function, and nothing here is logged or stored.
 *
 * The API key lives only in Vercel's environment as FIREWORKS_API_KEY and is
 * never returned in a response or written to a log.
 */
import { z } from "zod";

declare const process: { env: Record<string, string | undefined> };

const FIREWORKS_BASE =
  process.env.FIREWORKS_API_BASE ?? "https://api.fireworks.ai/inference/v1";
const MODEL = "auto";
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
// so the real ceiling is still the Nexus Pro allowance shared with the coding agent.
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

type UpstreamResult =
  | {
      ok: true;
      content: string;
      model: string;
      usage: { input: number; output: number };
    }
  | { ok: false; response: Response };

async function callUpstream(
  apiKey: string,
  messages: { role: "system" | "user" | "assistant"; content: string }[],
): Promise<UpstreamResult> {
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
        messages,
        max_tokens: MAX_OUTPUT_TOKENS,
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch {
    return {
      ok: false,
      response: fail(
        503,
        "model_unavailable",
        "Nexus Auto could not be reached. The analysers still work; try again in a moment.",
      ),
    };
  }

  if (!upstream.ok) {
    if (upstream.status === 429) {
      return {
        ok: false,
        response: fail(
          429,
          "rate_limited",
          "Nexus Auto is busy right now. Wait a few seconds and try again.",
        ),
      };
    }
    if (upstream.status === 402 || upstream.status === 403) {
      return {
        ok: false,
        response: fail(
          402,
          "budget_exhausted",
          "The model budget for this run is used up. Your best result so far is kept and can still be exported.",
        ),
      };
    }
    return {
      ok: false,
      response: fail(
        502,
        "model_unavailable",
        "Nexus Auto did not answer. The analysers still work; try again in a moment.",
      ),
    };
  }

  let body: unknown;
  try {
    body = await upstream.json();
  } catch {
    return {
      ok: false,
      response: fail(
        502,
        "model_unavailable",
        "Nexus Auto returned a reply Rosetta could not read.",
      ),
    };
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

  const apiKey = process.env.FIREWORKS_API_KEY;
  if (!apiKey) {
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

  const messages: { role: "system" | "user" | "assistant"; content: string }[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: buildUserMessage(proposeRequest) },
  ];

  const first = await callUpstream(apiKey, messages);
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
    const repair = await callUpstream(apiKey, [
      ...messages,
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
      "Nexus Auto did not return a usable patch. The current description is unchanged; try again.",
    );
  }

  const ms = Math.round(performance.now() - started);
  return Response.json({ patches, model, usage, ms });
}
