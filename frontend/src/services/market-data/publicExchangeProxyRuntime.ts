import { compactPublicExchangePayload } from "./publicExchangeProxyPayload.ts";
import type { PublicExchangeUpstreamPlan } from "./publicExchangeProxyProtocol.ts";

export const PUBLIC_EXCHANGE_BODY_LIMIT = 16 * 1024 * 1024;
export const PUBLIC_EXCHANGE_TIMEOUT_MS = 12_000;

export interface PublicExchangeProxyResult {
  status: number;
  contentType: string;
  body: Uint8Array;
}

export type PublicExchangeUpstreamErrorKind =
  | "timeout"
  | "unavailable"
  | "too-large"
  | "busy"
  | "invalid-json";

export class PublicExchangeUpstreamError extends Error {
  constructor(readonly kind: PublicExchangeUpstreamErrorKind, message: string) {
    super(message);
    this.name = "PublicExchangeUpstreamError";
  }
}

interface RuntimeOptions {
  maxConcurrent?: number;
  maxPending?: number;
  timeoutMs?: number;
  bodyLimit?: number;
}

class RequestLimiter {
  private active = 0;
  private readonly waiting: Array<(release: () => void) => void> = [];

  constructor(
    private readonly maximum: number,
    private readonly maximumWaiting: number,
  ) {}

  acquire(): Promise<(() => void) | null> {
    if (this.active < this.maximum) {
      this.active++;
      return Promise.resolve(this.releaseOnce());
    }
    if (this.waiting.length >= this.maximumWaiting) return Promise.resolve(null);
    return new Promise(resolve => {
      this.waiting.push(release => resolve(release));
    });
  }

  private releaseOnce(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.waiting.shift();
      if (next) next(this.releaseOnce());
      else this.active--;
    };
  }
}

async function readBoundedBody(
  response: Response,
  limit: number,
): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) {
    await response.body?.cancel();
    throw new PublicExchangeUpstreamError(
      "too-large",
      "Public exchange response is too large.",
    );
  }
  if (!response.body) return new Uint8Array();

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new PublicExchangeUpstreamError(
          "too-large",
          "Public exchange response is too large.",
        );
      }
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel(error).catch(() => undefined);
    throw error;
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

function parseJson(body: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body)) as unknown;
  } catch {
    throw new PublicExchangeUpstreamError(
      "invalid-json",
      "Public exchange returned invalid JSON.",
    );
  }
}

function encodeCompactBinance(
  plan: PublicExchangeUpstreamPlan,
  response: Response,
  body: Uint8Array,
  limit: number,
): Uint8Array {
  const compact = compactPublicExchangePayload(plan, parseJson(body), response.ok);
  if (compact === undefined) return body;
  const encoded = new TextEncoder().encode(JSON.stringify(compact));
  if (encoded.byteLength > limit) {
    throw new PublicExchangeUpstreamError(
      "too-large",
      "Public exchange response is too large.",
    );
  }
  return encoded;
}

/** Runtime shared by Vite and the legacy HTTP adapter. */
export class PublicExchangeProxyRuntime {
  private readonly limiter: RequestLimiter;
  private readonly timeoutMs: number;
  private readonly bodyLimit: number;

  constructor(options: RuntimeOptions = {}) {
    this.limiter = new RequestLimiter(
      Math.max(1, options.maxConcurrent ?? 8),
      Math.max(0, options.maxPending ?? 32),
    );
    this.timeoutMs = options.timeoutMs ?? PUBLIC_EXCHANGE_TIMEOUT_MS;
    this.bodyLimit = options.bodyLimit ?? PUBLIC_EXCHANGE_BODY_LIMIT;
  }

  async execute(
    plan: PublicExchangeUpstreamPlan,
    requestSignal?: AbortSignal,
  ): Promise<PublicExchangeProxyResult> {
    const release = await this.limiter.acquire();
    if (!release) {
      throw new PublicExchangeUpstreamError("busy", "Public exchange service is busy.");
    }
    const controller = new AbortController();
    const abort = () => controller.abort(requestSignal?.reason);
    requestSignal?.addEventListener("abort", abort, { once: true });
    if (requestSignal?.aborted) abort();
    const timer = setTimeout(() => controller.abort("timeout"), this.timeoutMs);

    try {
      const response = await fetch(plan.upstream, {
        method: "GET",
        signal: controller.signal,
        cache: "no-store",
        redirect: "error",
        headers: { accept: "application/json" },
      });
      let body = await readBoundedBody(response, this.bodyLimit);
      const compactable = plan.provider === "binance" && response.ok && (
        plan.endpoint === "/api/v3/exchangeInfo" ||
        plan.endpoint === "/api/v3/ticker/24hr"
      );
      if (compactable) body = encodeCompactBinance(plan, response, body, this.bodyLimit);
      return {
        status: response.status,
        contentType: response.headers.get("content-type") ?? "application/json",
        body,
      };
    } catch (error) {
      if (error instanceof PublicExchangeUpstreamError) throw error;
      const timedOut = controller.signal.aborted && controller.signal.reason === "timeout";
      throw new PublicExchangeUpstreamError(
        timedOut ? "timeout" : "unavailable",
        "Public exchange service is unavailable.",
      );
    } finally {
      clearTimeout(timer);
      requestSignal?.removeEventListener("abort", abort);
      release();
    }
  }
}
