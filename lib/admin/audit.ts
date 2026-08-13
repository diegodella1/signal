import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/db/client";
import { isDemoMode } from "@/lib/env";

export type AuditEntry = {
  id: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: Record<string, unknown>;
  requestId: string;
  occurredAt: string;
};

declare global {
  var __signalAdminAudit: AuditEntry[] | undefined;
}

const demoAudit = globalThis.__signalAdminAudit ?? [];
if (process.env.NODE_ENV !== "production") globalThis.__signalAdminAudit = demoAudit;

export async function recordAudit(input: Omit<AuditEntry, "id" | "occurredAt">) {
  if (isDemoMode()) {
    demoAudit.unshift({ ...input, id: crypto.randomUUID(), occurredAt: new Date().toISOString() });
    demoAudit.splice(200);
    return;
  }
  await getPrisma().adminAudit.create({
    data: {
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      summary: input.summary as Prisma.InputJsonValue,
      requestId: input.requestId,
    },
  });
}

export async function listAudit(limit = 50): Promise<AuditEntry[]> {
  if (isDemoMode()) return demoAudit.slice(0, limit);
  const rows = await getPrisma().adminAudit.findMany({ orderBy: { occurredAt: "desc" }, take: limit });
  return rows.map((row) => ({
    id: row.id,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    summary: row.summary as Record<string, unknown>,
    requestId: row.requestId,
    occurredAt: row.occurredAt.toISOString(),
  }));
}
