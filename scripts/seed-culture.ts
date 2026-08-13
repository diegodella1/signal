import "dotenv/config";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client";
import { getPrisma } from "../lib/db/client";

const candidateSchema = z.array(z.object({
  franchise: z.enum(["RABBIT_HOLE", "RIGHT_NOW"]), slug: z.string().regex(/^[a-z0-9-]+$/), title: z.string().min(5).max(180),
  dek: z.string().max(280).optional(), hook: z.string().max(280).optional(), radioScript: z.string().min(40).max(2_000),
  webBodyMd: z.string().min(20).max(10_000), socialScript: z.string().max(2_000).optional(), socialCaption: z.string().max(500).optional(),
  topics: z.array(z.string()).min(1), sourceClaims: z.array(z.object({ text: z.string(), sourceUrls: z.array(z.url()).min(1) })).min(1),
  score: z.number().min(0).max(1), confidence: z.number().min(0).max(1), expiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
})).min(1).max(100);

const path = process.argv[2];
if (!path) throw new Error("Usage: pnpm culture:seed -- <reviewed-candidates.json>");
const candidates = candidateSchema.parse(JSON.parse(await readFile(path, "utf8")));
const prisma = getPrisma();
for (const item of candidates) {
  await prisma.editorialItem.upsert({
    where: { slug: item.slug },
    create: { kind: "CULTURE", franchise: item.franchise, slug: item.slug, status: "REVIEW", title: item.title, dek: item.dek, hook: item.hook, radioScript: item.radioScript, webBodyMd: item.webBodyMd, socialScript: item.socialScript, socialCaption: item.socialCaption, topics: item.topics, score: item.score, confidence: item.confidence, sensitivity: "LOW", evergreen: item.franchise === "RABBIT_HOLE", validFrom: new Date(), expiresAt: item.expiresAt ? new Date(item.expiresAt) : null, sourceClaims: item.sourceClaims as Prisma.InputJsonValue },
    update: { title: item.title, dek: item.dek, hook: item.hook, radioScript: item.radioScript, webBodyMd: item.webBodyMd, score: item.score, confidence: item.confidence, sourceClaims: item.sourceClaims as Prisma.InputJsonValue, version: { increment: 1 }, status: "REVIEW" },
  });
}
console.info(JSON.stringify({ imported: candidates.length, status: "REVIEW" }));
await prisma.$disconnect();
