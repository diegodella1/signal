import type { Prisma } from "@/generated/prisma/client";

export const jobNames = ["refresh-schedule", "ingest-news", "build-news", "generate-tts", "ingest-visuals", "cleanup"] as const;
export type JobName = (typeof jobNames)[number];
export type JobStats = Record<string, string | number | boolean | null>;
export type JobContext = { tx: Prisma.TransactionClient; dryRun: boolean; now: Date; batchSize: number; targetId?: string };
export type JobHandler = (context: JobContext) => Promise<JobStats>;
