import { lookup as dnsLookup } from "node:dns/promises";
import { request as httpsRequest, type RequestOptions } from "node:https";
import { isIP } from "node:net";
import { isRecord } from "../utils/isRecord";

export const CUSTOM_DATA_TIMEOUT_MS = 8_000;
export const CUSTOM_DATA_MAX_RESPONSE_BYTES = 1_048_576;
export const CUSTOM_DATA_MAX_REQUEST_BYTES = 16_384;
export const CUSTOM_DATA_MAX_LIMIT = 5_000;

const ALLOWED_TIMEFRAMES = new Set([
  "1m", "3m", "5m", "15m", "30m", "1H", "2H", "4H", "1D", "1W", "1M",
]);

export class CustomDataProxyError extends Error {
  constructor(readonly status: 400 | 502, message: string) {
    super(message);
    this.name = "CustomDataProxyError";
  }
}

export interface CustomDataProxyInput {
  endpoint: string;
  token?: string;
  symbol: string;
  timeframe: string;
  limit: number;
  before?: number;
}

export interface CustomResolvedAddress {
  address: string;
  family: 4 | 6;
}

export interface PinnedRequestOptions {
  token?: string;
  address: string;
  family: 4 | 6;
  timeoutMs: number;
  maxBytes: number;
}

export interface PinnedResponse {
  status: number;
  headers: Readonly<Record<string, string | undefined>>;
  body: Uint8Array;
}

/** Injection points keep proxy policy tests offline; production uses DNS + pinned HTTPS below. */
export interface CustomDataProxyOptions {
  resolveAddresses?: (hostname: string) => Promise<readonly CustomResolvedAddress[]>;
  requestPinned?: (url: URL, options: PinnedRequestOptions) => Promise<PinnedResponse>;
}

function parseInput(input: unknown): CustomDataProxyInput {
  if (!isRecord(input)) throw new CustomDataProxyError(400, "Invalid market data request.");
  const { endpoint, token, symbol, timeframe, limit, before } = input;
  if (
    typeof endpoint !== "string" || endpoint.length === 0 || endpoint.length > 2_048 ||
    typeof symbol !== "string" || symbol.trim().length === 0 || symbol.length > 160 ||
    typeof timeframe !== "string" || !ALLOWED_TIMEFRAMES.has(timeframe) ||
    typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > CUSTOM_DATA_MAX_LIMIT ||
    (before !== undefined && (typeof before !== "number" || !Number.isSafeInteger(before) || before <= 0 || before >= 100_000_000_000)) ||
    (token !== undefined && (typeof token !== "string" || token.length > 4_096 || /[\r\n]/.test(token)))
  ) {
    throw new CustomDataProxyError(400, "Invalid market data request.");
  }
  return {
    endpoint,
    ...(typeof token === "string" && token.length > 0 ? { token } : {}),
    symbol: symbol.trim(),
    timeframe,
    limit,
    ...(before !== undefined ? { before: before as number } : {}),
  };
}

interface ValidatedEndpoint {
  url: URL;
  hostname: string;
  isLocalFixture: boolean;
}

function parseEndpoint(endpoint: string): ValidatedEndpoint {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new CustomDataProxyError(400, "Endpoint must be an absolute HTTPS URL.");
  }
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const authority = endpoint.match(/^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i)?.[1] ?? "";
  const rawHost = authority.slice(authority.lastIndexOf("@") + 1)
    .replace(/:\d+$/, "")
    .toLowerCase();
  const localFixture =
    process.env.NODE_ENV !== "production" &&
    (rawHost === "localhost" || rawHost === "127.0.0.1") &&
    url.protocol === "http:";
  if (
    (url.protocol !== "https:" && !localFixture) ||
    url.username !== "" || url.password !== "" || url.hash !== "" ||
    authority.includes("@") || endpoint.includes("#") || endpoint.includes("?") ||
    url.search !== "" || hostname === "" || url.port === "0"
  ) {
    throw new CustomDataProxyError(400, "Endpoint must be a plain HTTPS URL without credentials or query parameters.");
  }
  return { url, hostname, isLocalFixture: localFixture };
}

/** Require an exact origin match for cookie-authenticated same-origin proxy requests. */
export function isStrictSameOrigin(rawOrigin: string | null, expectedOrigin: string): boolean {
  if (!rawOrigin) return false;
  try {
    const origin = new URL(rawOrigin);
    return origin.origin === expectedOrigin && origin.pathname === "/" &&
      origin.search === "" && origin.hash === "" &&
      origin.username === "" && origin.password === "";
  } catch {
    return false;
  }
}

function ipv4Parts(address: string): number[] | null {
  if (isIP(address) !== 4) return null;
  const parts = address.split(".").map(Number);
  return parts.length === 4 && parts.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)
    ? parts
    : null;
}

function isPublicIPv4(address: string): boolean {
  const p = ipv4Parts(address);
  if (!p) return false;
  const [a, b, c, d] = p;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && (b === 0 || b === 168)) return false;
  if (a === 192 && b === 0 && c === 2) return false;
  if (a === 192 && b === 88 && c === 99) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  if (a === 255 && b === 255 && c === 255 && d === 255) return false;
  return true;
}

function ipv6Groups(address: string): number[] | null {
  if (isIP(address) !== 6 || address.includes("%")) return null;
  let value = address.toLowerCase();
  let ipv4Tail: number[] = [];
  const lastColon = value.lastIndexOf(":");
  const tail = value.slice(lastColon + 1);
  if (tail.includes(".")) {
    const parts = ipv4Parts(tail);
    if (!parts) return null;
    ipv4Tail = [(parts[0] << 8) | parts[1], (parts[2] << 8) | parts[3]];
    value = `${value.slice(0, lastColon)}:${ipv4Tail[0].toString(16)}:${ipv4Tail[1].toString(16)}`;
  }
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":").map((part) => Number.parseInt(part, 16)) : [];
  const right = halves.length === 2 && halves[1]
    ? halves[1].split(":").map((part) => Number.parseInt(part, 16))
    : [];
  const missing = 8 - left.length - right.length;
  const groups = halves.length === 1
    ? left
    : [...left, ...Array(Math.max(0, missing)).fill(0), ...right];
  return groups.length === 8 && groups.every((part) => Number.isInteger(part) && part >= 0 && part <= 0xffff)
    ? groups
    : null;
}

function isPublicIPv6(address: string): boolean {
  const groups = ipv6Groups(address);
  if (!groups) return false;
  const [first, second] = groups;
  // Permit only global unicast 2000::/3, excluding special, transition,
  // benchmarking, and documentation blocks that are not public destinations.
  if (first < 0x2000 || first > 0x3fff) return false;
  if (first === 0x2001 && (second <= 0x01ff || second === 0x0db8)) return false;
  if (first === 0x2002) return false; // 6to4 embeds an untrusted IPv4 route.
  if (first === 0x3fff && (second & 0xf000) === 0) return false; // documentation prefix.
  return true;
}

function isPublicAddress(address: string, family: number): address is string {
  return family === 4 ? isPublicIPv4(address) : family === 6 ? isPublicIPv6(address) : false;
}

async function resolvePublicAddresses(hostname: string): Promise<readonly CustomResolvedAddress[]> {
  const literalFamily = isIP(hostname);
  let addresses: readonly CustomResolvedAddress[];
  try {
    addresses = literalFamily
      ? [{ address: hostname, family: literalFamily as 4 | 6 }]
      : (await dnsLookup(hostname, { all: true, verbatim: true })).map((entry) => ({
          address: entry.address,
          family: entry.family === 6 ? 6 as const : 4 as const,
        }));
  } catch {
    throw new CustomDataProxyError(502, "Market data source DNS lookup failed.");
  }
  if (
    addresses.length === 0 ||
    addresses.some((entry) => !isPublicAddress(entry.address, entry.family))
  ) {
    throw new CustomDataProxyError(400, "Endpoint resolves to a non-public network address.");
  }
  return addresses;
}

function buildTarget(endpoint: URL, request: CustomDataProxyInput): URL {
  const target = new URL(endpoint);
  target.searchParams.set("symbol", request.symbol);
  target.searchParams.set("timeframe", request.timeframe);
  target.searchParams.set("limit", String(request.limit));
  if (request.before !== undefined) target.searchParams.set("before", String(request.before));
  return target;
}

async function requestOverPinnedHttps(
  url: URL,
  options: PinnedRequestOptions,
  addresses: readonly CustomResolvedAddress[],
): Promise<PinnedResponse> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finishReject = (error: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    };
    const timer = setTimeout(() => {
      req.destroy();
      finishReject(new Error("request timeout"));
    }, options.timeoutMs);
    const pinnedLookup: NonNullable<RequestOptions["lookup"]> = (hostname, lookupOptions, callback) => {
      if (hostname.toLowerCase().replace(/^\[|\]$/g, "") !== url.hostname.toLowerCase().replace(/^\[|\]$/g, "")) {
        callback(new Error("hostname mismatch"), "0.0.0.0", 4);
        return;
      }
      const selected = addresses[0];
      if (!selected) {
        callback(new Error("no pinned address"), "0.0.0.0", 4);
        return;
      }
      if (typeof lookupOptions === "object" && lookupOptions.all) {
        callback(null, [...addresses]);
      } else {
        callback(null, selected.address, selected.family);
      }
    };
    const headers: Record<string, string> = { accept: "application/json" };
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    const requestHostname = url.hostname.replace(/^\[|\]$/g, "");
    const req = httpsRequest(url, {
      method: "GET",
      headers,
      lookup: pinnedLookup,
      ...(isIP(requestHostname) === 0 ? { servername: requestHostname } : {}),
      rejectUnauthorized: true,
    }, (response) => {
      const chunks: Buffer[] = [];
      let bytes = 0;
      const contentLength = Number(response.headers["content-length"]);
      if (Number.isFinite(contentLength) && contentLength > options.maxBytes) {
        response.destroy();
        finishReject(new Error("response too large"));
        return;
      }
      response.on("data", (chunk: Buffer | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += buffer.byteLength;
        if (bytes > options.maxBytes) {
          response.destroy();
          finishReject(new Error("response too large"));
          return;
        }
        chunks.push(buffer);
      });
      response.on("end", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const responseHeaders: Record<string, string | undefined> = {};
        for (const [key, value] of Object.entries(response.headers)) {
          responseHeaders[key.toLowerCase()] = Array.isArray(value) ? value.join(",") : value;
        }
        resolve({ status: response.statusCode ?? 0, headers: responseHeaders, body: Buffer.concat(chunks) });
      });
      response.on("error", finishReject);
    });
    req.on("error", finishReject);
    req.end();
  });
}

/** Securely GET one custom-source payload; the returned value is still schema-validated by the caller. */
export async function proxyCustomMarketData(
  input: unknown,
  options: CustomDataProxyOptions = {},
): Promise<unknown> {
  const request = parseInput(input);
  const { url: endpoint, hostname, isLocalFixture } = parseEndpoint(request.endpoint);
  const target = buildTarget(endpoint, request);
  let addresses: readonly CustomResolvedAddress[] = [];
  if (!isLocalFixture) {
    addresses = await (options.resolveAddresses ?? resolvePublicAddresses)(hostname);
    if (
      addresses.length === 0 ||
      addresses.some((entry) => !isPublicAddress(entry.address, entry.family))
    ) {
      throw new CustomDataProxyError(400, "Endpoint resolves to a non-public network address.");
    }
  }

  let response: PinnedResponse;
  try {
    const requestOptions: PinnedRequestOptions = {
      ...(request.token ? { token: request.token } : {}),
      address: addresses[0]?.address ?? endpoint.hostname,
      family: addresses[0]?.family ?? (isIP(endpoint.hostname) === 6 ? 6 : 4),
      timeoutMs: CUSTOM_DATA_TIMEOUT_MS,
      maxBytes: CUSTOM_DATA_MAX_RESPONSE_BYTES,
    };
    response = options.requestPinned
      ? await options.requestPinned(target, requestOptions)
      : isLocalFixture
        ? await requestLocalFixture(target, requestOptions)
        : await requestOverPinnedHttps(target, requestOptions, addresses);
  } catch {
    throw new CustomDataProxyError(502, "Market data source request failed.");
  }
  if (response.status >= 300 && response.status < 400) {
    throw new CustomDataProxyError(502, "Market data source redirects are not allowed.");
  }
  if (response.status < 200 || response.status >= 300) {
    throw new CustomDataProxyError(502, "Market data source returned an unsuccessful response.");
  }
  if (response.body.byteLength > CUSTOM_DATA_MAX_RESPONSE_BYTES) {
    throw new CustomDataProxyError(502, "Market data source response is too large.");
  }
  try {
    return JSON.parse(new TextDecoder().decode(response.body)) as unknown;
  } catch {
    throw new CustomDataProxyError(502, "Market data source returned invalid JSON.");
  }
}

async function requestLocalFixture(
  url: URL,
  options: PinnedRequestOptions,
): Promise<PinnedResponse> {
  const response = await fetch(url, {
    method: "GET",
    headers: {
      accept: "application/json",
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(options.timeoutMs),
  });
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > options.maxBytes) {
          await reader.cancel();
          throw new CustomDataProxyError(502, "Market data source response is too large.");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  const body = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { status: response.status, headers: {}, body };
}
