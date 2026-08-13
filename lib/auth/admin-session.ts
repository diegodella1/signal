import "server-only";

import { timingSafeEqual } from "node:crypto";
import { ServiceError } from "@/lib/api/errors";
import { createOpaqueToken, hashOpaqueToken, verifyPassword } from "@/lib/auth/crypto";
import { getPrisma } from "@/lib/db/client";
import { getEnv, isDemoMode } from "@/lib/env";

export const ADMIN_COOKIE = "signal_admin";
export const ADMIN_CSRF_COOKIE = "signal_admin_csrf";

type StoredSession = {
  id: string;
  tokenHash: string;
  csrfHash: string;
  expiresAt: Date;
  lastSeenAt: Date;
};

declare global {
  var __signalAdminSessions: Map<string, StoredSession> | undefined;
}

const demoSessions = globalThis.__signalAdminSessions ?? new Map<string, StoredSession>();
if (process.env.NODE_ENV !== "production") globalThis.__signalAdminSessions = demoSessions;

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function createAdminSession(password: string) {
  const env = getEnv();
  if (!env.ADMIN_PASSWORD_HASH) {
    throw new ServiceError("ADMIN_NOT_CONFIGURED", "Admin access is not configured.", 503);
  }
  if (!(await verifyPassword(env.ADMIN_PASSWORD_HASH, password))) {
    throw new ServiceError("INVALID_CREDENTIALS", "Password not accepted.", 401);
  }

  const token = createOpaqueToken();
  const csrf = createOpaqueToken();
  const expiresAt = new Date(Date.now() + env.ADMIN_SESSION_HOURS * 60 * 60 * 1_000);
  const data = {
    tokenHash: hashOpaqueToken(token),
    csrfHash: hashOpaqueToken(csrf),
    expiresAt,
  };

  if (isDemoMode()) {
    const session: StoredSession = {
      id: crypto.randomUUID(),
      ...data,
      lastSeenAt: new Date(),
    };
    demoSessions.set(data.tokenHash, session);
  } else {
    await getPrisma().adminSession.create({ data });
  }
  return { token, csrf, expiresAt };
}

export async function getAdminSession(token: string | undefined) {
  if (!token) return null;
  const tokenHash = hashOpaqueToken(token);
  const now = new Date();
  if (isDemoMode()) {
    const session = demoSessions.get(tokenHash);
    if (!session || session.expiresAt <= now) {
      demoSessions.delete(tokenHash);
      return null;
    }
    session.lastSeenAt = now;
    return session;
  }
  const prisma = getPrisma();
  const session = await prisma.adminSession.findUnique({ where: { tokenHash } });
  if (!session || session.expiresAt <= now) {
    if (session) await prisma.adminSession.delete({ where: { id: session.id } });
    return null;
  }
  await prisma.adminSession.update({ where: { id: session.id }, data: { lastSeenAt: now } });
  return session;
}

export async function requireAdminSession(token: string | undefined) {
  const session = await getAdminSession(token);
  if (!session) throw new ServiceError("ADMIN_AUTH_REQUIRED", "Admin sign-in required.", 401);
  return session;
}

export async function requireAdminCsrf(token: string | undefined, csrf: string | undefined) {
  const session = await requireAdminSession(token);
  if (!csrf || !safeEqual(session.csrfHash, hashOpaqueToken(csrf))) {
    throw new ServiceError("INVALID_CSRF", "Security token is missing or invalid.", 403);
  }
  return session;
}

export async function revokeAdminSession(token: string | undefined) {
  if (!token) return;
  const tokenHash = hashOpaqueToken(token);
  if (isDemoMode()) demoSessions.delete(tokenHash);
  else await getPrisma().adminSession.deleteMany({ where: { tokenHash } });
}

export function cookieSettings(httpOnly = true) {
  return {
    httpOnly,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: getEnv().ADMIN_SESSION_HOURS * 60 * 60,
  };
}
