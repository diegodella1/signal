import "server-only";

import { timingSafeEqual } from "node:crypto";
import { ServiceError } from "@/lib/api/errors";
import { getEnv } from "@/lib/env";

function equal(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function authorizeCron(request: Request) {
  const secret = getEnv().CRON_SECRET;
  if (!secret) throw new ServiceError("CRON_NOT_CONFIGURED", "Cron access is not configured.", 503);
  const authorization = request.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer ") || !equal(authorization.slice(7), secret)) {
    throw new ServiceError("CRON_AUTH_REQUIRED", "Cron authorization failed.", 401);
  }
}

export function cronInput(request: Request, jobName: string, cadenceMinutes: number) {
  const url = new URL(request.url);
  const dryRun = url.searchParams.get("dryRun") === "true";
  if (dryRun && process.env.NODE_ENV === "production") {
    throw new ServiceError("DRY_RUN_DISABLED", "Dry run is disabled in production.", 400);
  }
  const requestedBatch = Number(url.searchParams.get("batch") ?? 0);
  const batchSize = Number.isInteger(requestedBatch) && requestedBatch > 0 ? Math.min(100, requestedBatch) : 0;
  const bucketMs = cadenceMinutes * 60_000;
  const bucket = Math.floor(Date.now() / bucketMs);
  const rawKey = request.headers.get("x-idempotency-key") ?? `${jobName}:${bucket}${dryRun ? ":dry" : ""}`;
  if (!/^[a-zA-Z0-9:._-]{3,180}$/.test(rawKey)) throw new ServiceError("INVALID_IDEMPOTENCY_KEY", "Invalid idempotency key.", 400);
  return { dryRun, batchSize, idempotencyKey: rawKey };
}
