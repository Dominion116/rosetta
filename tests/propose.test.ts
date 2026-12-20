import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../api/propose";

const PATCH_JSON = JSON.stringify({
  patches: [{ ops: [{ op: "rename", target: "body", name: "payload" }], reason: "name it", findings: [] }],
});

const BODY = {
  runId: "test-run",
  round: 1,
  mode: "structure",
  description: { rdl: 1, endian: "le", root: { type: "struct", fields: [] } },
  findings: [],
  excerpts: [{ sample: 0, offset: 0, hex: "00ff" }],
  anchors: [],
  failures: [],
};

let ip = 0;
function request(): Request {
  ip += 1;
  return new Request("http://localhost/api/propose", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${ip}` },
    body: JSON.stringify(BODY),
  });
}

function anthropicReply(text: string, model = "claude-sonnet-5-5", extra: Record<string, unknown> = {}): Response {
  return Response.json({
    model,
    stop_reason: "end_turn",
    content: [
      { type: "thinking", thinking: "" },
      { type: "text", text },
    ],
    usage: { input_tokens: 120, output_tokens: 40 },
    ...extra,
  });
}

const env = process.env;
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  process.env = { ...env };
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_MODEL;
  delete process.env.FIREWORKS_API_KEY;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  process.env = env;
  vi.unstubAllGlobals();
});

describe("POST /api/propose with ANTHROPIC_API_KEY", () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = "test-anthropic-key";
    process.env.FIREWORKS_API_KEY = "test-fireworks-key";
  });

  it("calls the Messages API with the system field and returns the served model", async () => {
    fetchMock.mockResolvedValueOnce(anthropicReply(PATCH_JSON));
    const response = await POST(request());
    expect(response.status).toBe(200);
    const body = (await response.json()) as { model: string; usage: { input: number; output: number }; patches: unknown[] };
    expect(body.model).toBe("claude-sonnet-5-5");
    expect(body.usage).toEqual({ input: 120, output: 40 });
    expect(body.patches).toHaveLength(1);

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    const headers = init?.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("test-anthropic-key");
    expect(headers["anthropic-version"]).toBe("2023-06-01");
    const sent = JSON.parse(String(init?.body)) as { model: string; system: string; messages: { role: string }[] };
    expect(sent.model).toBe("claude-sonnet-5-5");
    expect(sent.system).toContain("RDL");
    expect(sent.messages.every((m) => m.role === "user" || m.role === "assistant")).toBe(true);
  });

  it("uses ANTHROPIC_MODEL and reports the model named in the reply", async () => {
    process.env.ANTHROPIC_MODEL = "claude-haiku-5-5";
    fetchMock.mockResolvedValueOnce(anthropicReply(PATCH_JSON, "claude-haiku-5-5"));
    const response = await POST(request());
    const body = (await response.json()) as { model: string };
    expect(body.model).toBe("claude-haiku-5-5");
    const sent = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as { model: string; fallbacks?: unknown };
    expect(sent.model).toBe("claude-haiku-5-5");
    expect(sent.fallbacks).toBeUndefined();
  });

  it("makes one repair attempt after an unusable reply", async () => {
    fetchMock.mockResolvedValueOnce(anthropicReply("not json")).mockResolvedValueOnce(anthropicReply(PATCH_JSON));
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const body = (await response.json()) as { usage: { input: number } };
    expect(body.usage.input).toBe(240);
  });

  it("returns bad_model_output when the repair also fails", async () => {
    fetchMock.mockImplementation(async () => anthropicReply("still not json"));
    const response = await POST(request());
    expect(response.status).toBe(422);
    expect(((await response.json()) as { error: string }).error).toBe("bad_model_output");
  });

  it.each([
    [429, { error: { type: "rate_limit_error", message: "Rate limited" } }, 429, "rate_limited"],
    [400, { error: { type: "invalid_request_error", message: "Your credit balance is too low to access the API." } }, 402, "budget_exhausted"],
    [401, { error: { type: "authentication_error", message: "invalid x-api-key" } }, 502, "model_unavailable"],
    [403, { error: { type: "permission_error", message: "forbidden" } }, 502, "model_unavailable"],
    [500, { error: { type: "api_error", message: "Internal error" } }, 502, "model_unavailable"],
    [529, { error: { type: "overloaded_error", message: "Overloaded" } }, 502, "model_unavailable"],
  ])("maps upstream %i to %s", async (upstreamStatus, upstreamBody, status, code) => {
    fetchMock.mockResolvedValueOnce(Response.json(upstreamBody, { status: upstreamStatus }));
    const response = await POST(request());
    expect(response.status).toBe(status);
    const body = (await response.json()) as { error: string; message: string };
    expect(body.error).toBe(code);
    expect(body.message).not.toMatch(/Nexus|key/i);
  });

  it("reports model_unavailable when the network call fails", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(((await response.json()) as { error: string }).error).toBe("model_unavailable");
  });
});

describe("POST /api/propose without ANTHROPIC_API_KEY", () => {
  it("keeps the Nexus Auto path", async () => {
    process.env.FIREWORKS_API_KEY = "test-fireworks-key";
    fetchMock.mockResolvedValueOnce(
      Response.json({
        model: "accounts/fireworks/models/served-model",
        choices: [{ message: { content: PATCH_JSON } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      }),
    );
    const response = await POST(request());
    expect(response.status).toBe(200);
    const body = (await response.json()) as { model: string };
    expect(body.model).toBe("accounts/fireworks/models/served-model");
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toMatch(/\/chat\/completions$/);
    const sent = JSON.parse(String(init?.body)) as { model: string; messages: { role: string }[] };
    expect(sent.model).toBe("auto");
    expect(sent.messages[0]?.role).toBe("system");
  });

  it("reports model_unavailable when no key is configured", async () => {
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(((await response.json()) as { error: string }).error).toBe("model_unavailable");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
