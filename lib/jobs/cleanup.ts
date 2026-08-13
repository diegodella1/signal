import "server-only";

import type { JobHandler } from "@/lib/jobs/types";

export const cleanup: JobHandler = async ({ tx, dryRun, now }) => {
  const sessionCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1_000);
  const historyCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1_000);
  const draftCutoff = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1_000);
  const broadcastCutoff = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1_000);
  const scheduleCutoff = new Date(now.getTime() - 8 * 60 * 60 * 1_000);
  const [sessions, history, drafts, expired, broadcast, schedule] = await Promise.all([
    tx.session.count({ where: { lastSeenAt: { lt: sessionCutoff } } }),
    tx.sessionHistory.count({ where: { occurredAt: { lt: historyCutoff } } }),
    tx.editorialItem.count({ where: { status: { in: ["DRAFT", "REJECTED", "TTS_FAILED"] }, updatedAt: { lt: draftCutoff } } }),
    tx.editorialItem.count({ where: { status: "PUBLISHED", expiresAt: { lt: now } } }),
    tx.broadcastSegment.count({ where: { endsAt: { lt: broadcastCutoff } } }),
    tx.stationSchedule.count({ where: { endsAt: { lt: scheduleCutoff }, locked: false } }),
  ]);
  if (!dryRun) {
    await tx.session.deleteMany({ where: { lastSeenAt: { lt: sessionCutoff } } });
    await tx.sessionHistory.deleteMany({ where: { occurredAt: { lt: historyCutoff } } });
    await tx.editorialItem.updateMany({ where: { status: "PUBLISHED", expiresAt: { lt: now } }, data: { status: "EXPIRED" } });
    await tx.editorialItem.deleteMany({ where: { status: { in: ["DRAFT", "REJECTED", "TTS_FAILED"] }, updatedAt: { lt: draftCutoff }, audioAssets: { none: {} } } });
    await tx.adminSession.deleteMany({ where: { expiresAt: { lt: now } } });
    await tx.broadcastSegment.deleteMany({ where: { endsAt: { lt: broadcastCutoff } } });
    await tx.stationSchedule.deleteMany({ where: { endsAt: { lt: scheduleCutoff }, locked: false } });
    await tx.jobRun.updateMany({
      where: { status: "RUNNING", startedAt: { lt: new Date(now.getTime() - 30 * 60 * 1_000) } },
      data: { status: "FAILED", finishedAt: now, error: "Marked failed after exceeding 30 minutes." },
    });
  }
  return { sessions, history, staleDrafts: drafts, expired, broadcast, schedule, dryRun };
};
