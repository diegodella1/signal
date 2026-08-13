import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/lib/env";

declare global {
  var __signalPrisma: PrismaClient | undefined;
}

export function getPrisma(): PrismaClient {
  if (globalThis.__signalPrisma) return globalThis.__signalPrisma;
  const connectionString = getEnv().DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_NOT_CONFIGURED");
  const adapter = new PrismaPg(
    { connectionString, max: 5, connectionTimeoutMillis: 10_000 },
    { schema: "signal" },
  );
  const client = new PrismaClient({ adapter });
  if (process.env.NODE_ENV !== "production") globalThis.__signalPrisma = client;
  return client;
}
