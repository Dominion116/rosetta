import { proposeResponseSchema, type ProposeRequest, type ProposeResponse } from "./schema";

export class ProposeError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "ProposeError";
    this.code = code;
  }
}

export async function proposeViaApi(
  request: ProposeRequest,
  options: { endpoint?: string; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<ProposeResponse> {
  const endpoint = options.endpoint ?? "/api/propose";
  const controller = new AbortController();
  const timeout = windowlessTimeout(() => controller.abort(), options.timeoutMs ?? 30_000);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onAbort);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new ProposeError("model_unavailable", "The model service returned a reply Rosetta could not read.");
    }
    if (!response.ok) {
      const error = body as { error?: unknown; message?: unknown };
      throw new ProposeError(
        typeof error.error === "string" ? error.error : "model_unavailable",
        typeof error.message === "string" ? error.message : "The model service did not answer.",
      );
    }
    const parsed = proposeResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new ProposeError("bad_model_output", "The model service returned an unexpected response shape.");
    }
    return parsed.data;
  } catch (error) {
    if (error instanceof ProposeError) throw error;
    if (options.signal?.aborted) throw new ProposeError("aborted", "The run was stopped.");
    throw new ProposeError("model_unavailable", "Nexus Auto could not be reached. Check your connection and try again.");
  } finally {
    windowlessClearTimeout(timeout);
    options.signal?.removeEventListener("abort", onAbort);
  }
}

function windowlessTimeout(fn: () => void, ms: number): number {
  return setTimeout(fn, ms);
}
function windowlessClearTimeout(id: number): void {
  clearTimeout(id);
}
