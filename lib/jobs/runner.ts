import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { Client } from "pg";
import { getPrisma } from "@/lib/db/client";
import { getEnv, isDemoMode } from "@/lib/env";
import { buildNews } from "@/lib/jobs/build-news";
import { cleanup } from "@/lib/jobs/cleanup";
import { generateTts } from "@/lib/jobs/generate-tts";
import { ingestNews } from "@/lib/jobs/ingest-news";
import { ingestVisuals } from "@/lib/jobs/ingest-visuals";
import { refreshSchedule } from "@/lib/jobs/refresh-schedule";
import type { JobHandler, JobName, JobStats } from "@/lib/jobs/types";
import { getStationSettings } from "@/lib/station/settings";

const handlers: Record<JobName, JobHandler> = {
  "refresh-schedule": refreshSchedule,
  "ingest-news": ingestNews,
  "build-news": buildNews,
  "generate-tts": generateTts,
  "ingest-visuals": ingestVisuals,
  cleanup,
};

class JobSkipped extends Error {
  constructor(readonly reason: "already_running" | "full_stop") {
    super(reason);
  }
}

export async function runJob(name: JobName, input: { idempotencyKey: string; dryRun: boolean; batchSize?: number; targetId?: string }) {
  if (isDemoMode()) return { jobName: name, status: "SKIPPED" as const, stats: { demo: true, dryRun: input.dryRun } };
  if ((await getStationSettings()).operationsPaused) {
    return { jobName: name, status: "SKIPPED" as const, stats: { reason: "full_stop", dryRun: input.dryRun } };
  }
  const prisma = getPrisma();
  let run;
  try {
    run = await prisma.jobRun.create({ data: { jobName: name, idempotencyKey: input.idempotencyKey, status: "RUNNING", startedAt: new Date() } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const prior = await prisma.jobRun.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      const staleRunning = prior?.status === "RUNNING" && prior.startedAt < new Date(Date.now() - 15 * 60_000);
      if (prior?.status === "FAILED" || staleRunning) {
        const claimed = await prisma.jobRun.updateMany({
          where: { id: prior.id, status: prior.status, startedAt: prior.startedAt },
          data: { status: "RUNNING", startedAt: new Date(), finishedAt: null, stats: {}, error: null },
        });
        if (claimed.count === 1) run = { ...prior, status: "RUNNING", startedAt: new Date(), finishedAt: null, stats: {}, error: null };
      }
      // Failed handlers are safe to retry: writes use upserts/state gates and the job lock still serializes execution.
      if (!run) {
        return { jobName: name, status: prior?.status ?? "SKIPPED", replay: true, stats: prior?.stats ?? {} };
      }
    }
    if (!run) throw error;
  }
  const lockClient = new Client({ connectionString: getEnv().DATABASE_URL, connectionTimeoutMillis: 10_000 });
  let locked = false;
  try {
    await lockClient.connect();
    const result = await lockClient.query<{ locked: boolean }>("SELECT pg_try_advisory_lock(hashtext($1)) AS locked", [name]);
    locked = result.rows[0]?.locked ?? false;
    if (!locked) throw new JobSkipped("already_running");
    if ((await getStationSettings()).operationsPaused) throw new JobSkipped("full_stop");
    const stats = await handlers[name]({
      tx: prisma as unknown as Prisma.TransactionClient,
      dryRun: input.dryRun,
      now: new Date(),
      batchSize: input.batchSize ?? 0,
      targetId: input.targetId,
    });
    await prisma.jobRun.update({ where: { id: run.id }, data: { status: "SUCCEEDED", finishedAt: new Date(), stats: stats as Prisma.InputJsonValue } });
    return { jobName: name, status: "SUCCEEDED" as const, stats };
  } catch (error) {
    const skipped = error instanceof JobSkipped;
    const status = skipped ? "SKIPPED" : "FAILED";
    const stats: JobStats = skipped ? { reason: error.reason } : {};
    await prisma.jobRun.update({ where: { id: run.id }, data: { status, finishedAt: new Date(), stats: stats as Prisma.InputJsonValue, error: skipped ? null : String(error).slice(0, 4_000) } });
    if (!skipped) throw error;
    return { jobName: name, status: "SKIPPED" as const, stats };
  } finally {
    if (locked) await lockClient.query("SELECT pg_advisory_unlock(hashtext($1))", [name]).catch(() => undefined);
    await lockClient.end().catch(() => undefined);
  }
}
