import "server-only";

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { ServiceError } from "@/lib/api/errors";

const blockedHostnameSuffixes = [".internal", ".lan", ".local", ".localhost", ".home"];

function publicIpv4(address: string) {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && (b === 0 || b === 168)) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51) return false;
  if (a === 203 && b === 0) return false;
  return true;
}

export function isPublicNewsAddress(address: string) {
  const normalized = address.toLowerCase().split("%")[0]!;
  const family = isIP(normalized);
  if (family === 4) return publicIpv4(normalized);
  if (family !== 6) return false;
  if (normalized.startsWith("::ffff:")) return publicIpv4(normalized.slice(7));
  if (normalized === "::" || normalized === "::1" || normalized.startsWith("2001:db8:")) return false;
  const firstGroup = Number.parseInt(normalized.split(":")[0] || "0", 16);
  return firstGroup >= 0x2000 && firstGroup <= 0x3fff;
}

export function normalizeNewsFeedUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ServiceError("INVALID_FEED_URL", "News feed URL is invalid.", 400);
  }
  if (url.protocol !== "https:") throw new ServiceError("INVALID_FEED_URL", "News feeds must use HTTPS.", 400);
  if (url.username || url.password) throw new ServiceError("INVALID_FEED_URL", "News feed URLs cannot contain credentials.", 400);
  if (url.port && url.port !== "443") throw new ServiceError("INVALID_FEED_URL", "News feeds must use the standard HTTPS port.", 400);
  const hostname = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (
    !hostname ||
    hostname === "localhost" ||
    blockedHostnameSuffixes.some((suffix) => hostname.endsWith(suffix)) ||
    (isIP(hostname) > 0 && !isPublicNewsAddress(hostname))
  ) {
    throw new ServiceError("FEED_HOST_BLOCKED", "News feed host is private or reserved.", 400);
  }
  url.hostname = hostname;
  url.hash = "";
  return url.toString();
}

export async function assertPublicNewsFeedUrl(value: string) {
  const normalized = normalizeNewsFeedUrl(value);
  const hostname = new URL(normalized).hostname.replace(/^\[|\]$/g, "");
  if (isIP(hostname) > 0) return normalized;
  let addresses: Array<{ address: string }>;
  try {
    addresses = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new ServiceError("FEED_HOST_UNRESOLVED", "News feed host could not be resolved.", 400, true);
  }
  if (addresses.length === 0 || addresses.some(({ address }) => !isPublicNewsAddress(address))) {
    throw new ServiceError("FEED_HOST_BLOCKED", "News feed host resolves to a private or reserved address.", 400);
  }
  return normalized;
}

export async function readBoundedNewsFeed(response: Response, maxBytes = 2 * 1024 * 1024) {
  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new ServiceError("FEED_TOO_LARGE", "News feed response exceeds the 2 MB limit.", 502);
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new ServiceError("FEED_TOO_LARGE", "News feed response exceeds the 2 MB limit.", 502);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}
