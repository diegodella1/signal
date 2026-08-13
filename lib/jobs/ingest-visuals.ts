import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { AicProvider } from "@/lib/providers/aic";
import { MetProvider } from "@/lib/providers/met";
import { NasaProvider } from "@/lib/providers/nasa";
import type { ImportedVisual, VisualProviderAdapter } from "@/lib/providers/types";
import { getEnv } from "@/lib/env";
import type { JobHandler } from "@/lib/jobs/types";
import { enrichVisualTags } from "@/lib/visuals/enrich-tags";

const adapters: Record<string, VisualProviderAdapter> = { MET: new MetProvider(), AIC: new AicProvider(), NASA: new NasaProvider() };

const ingestionPlans = {
  AIC: {
    weight: 0.58,
    searchesPerRun: 4,
    queries: ["photography", "landscape photography", "impressionism", "modern art", "abstract painting", "architecture", "textile design"],
  },
  MET: {
    weight: 0.34,
    searchesPerRun: 3,
    queries: ["photograph", "landscape photography", "landscape painting", "modern art", "decorative arts", "textile design", "architecture"],
  },
  NASA: {
    weight: 0.08,
    searchesPerRun: 1,
    queries: ["earth from space", "aurora", "aerial landscape"],
  },
} as const;

type PlannedProvider = keyof typeof ingestionPlans;

export function allocateVisualBudgets(selected: string[], total: number) {
  const providers = selected.filter((name): name is PlannedProvider => name in ingestionPlans);
  const boundedTotal = Math.max(1, Math.min(200, Math.floor(total)));
  const weightTotal = providers.reduce((sum, name) => sum + ingestionPlans[name].weight, 0);
  const allocations = providers.map((name) => {
    const exact = boundedTotal * ingestionPlans[name].weight / weightTotal;
    return { name, budget: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  let unassigned = boundedTotal - allocations.reduce((sum, item) => sum + item.budget, 0);
  for (const item of [...allocations].sort((left, right) => right.remainder - left.remainder)) {
    if (unassigned <= 0) break;
    item.budget += 1;
    unassigned -= 1;
  }
  return Object.fromEntries(allocations.map(({ name, budget }) => [name, budget])) as Partial<Record<PlannedProvider, number>>;
}

export function buildVisualSearchTasks(provider: PlannedProvider, budget: number, dayIndex = Math.floor(Date.now() / 86_400_000)) {
  const plan = ingestionPlans[provider];
  const count = Math.min(plan.searchesPerRun, Math.max(0, budget));
  if (count === 0) return [];
  const [anchor, ...rotating] = plan.queries;
  const queries: string[] = [anchor];
  for (let index = 1; index < count; index += 1) {
    queries.push(rotating[(dayIndex + index - 1) % rotating.length]!);
  }
  return queries.map((query, index) => ({
    query,
    limit: Math.floor(budget / count) + (index < budget % count ? 1 : 0),
  }));
}

function toData(asset: ImportedVisual) {
  return {
    provider: asset.provider,
    providerId: asset.providerId,
    sourceUrl: asset.sourceUrl,
    imageUrl: asset.imageUrl,
    thumbnailUrl: asset.thumbnailUrl,
    title: asset.title,
    creator: asset.creator,
    dateLabel: asset.dateLabel,
    medium: asset.medium,
    department: asset.department,
    description: asset.description,
    rightsStatus: asset.rightsStatus,
    licenseUrl: asset.licenseUrl,
    creditLine: asset.creditLine,
    rightsNotes: asset.rightsNotes,
    width: asset.width,
    height: asset.height,
    tags: enrichVisualTags(asset),
    safeForDisplay: false,
    metadata: asset.metadata as Prisma.InputJsonValue,
  };
}

export const ingestVisuals: JobHandler = async ({ tx, dryRun, batchSize }) => {
  const selected = getEnv().VISUAL_PROVIDERS.split(",").map((item) => item.trim().toUpperCase()).filter(Boolean);
  const totalBudget = Math.min(batchSize || 100, 100);
  const budgets = allocateVisualBudgets(selected, totalBudget);
  let fetched = 0;
  let imported = 0;
  let providersSucceeded = 0;
  const failedProviders: string[] = [];
  const failedQueries: string[] = [];
  let firstError: unknown;
  for (const name of selected) {
    const provider = adapters[name];
    if (!provider) continue;
    const budget = budgets[name as PlannedProvider] ?? 0;
    const assetsById = new Map<string, ImportedVisual>();
    let providerWorked = false;
    for (const task of buildVisualSearchTasks(name as PlannedProvider, budget)) {
      try {
        const assets = await provider.search(task.query, task.limit);
        providerWorked = true;
        for (const asset of assets) assetsById.set(asset.providerId, asset);
      } catch (error) {
        firstError ??= error;
        failedQueries.push(`${name}:${task.query}`);
        console.error(JSON.stringify({ level: "error", code: "VISUAL_QUERY_FAILED", provider: name, query: task.query, error: String(error) }));
      }
    }
    if (providerWorked) providersSucceeded += 1;
    else failedProviders.push(name);
    const assets = [...assetsById.values()].slice(0, budget);
    fetched += assets.length;
    if (dryRun) continue;
    for (const asset of assets) {
      const data = toData(asset);
      await tx.visualAsset.upsert({
        where: { provider_providerId: { provider: asset.provider, providerId: asset.providerId } },
        create: data,
        update: { ...data, safeForDisplay: undefined },
      });
      imported += 1;
    }
  }
  if (providersSucceeded === 0 && firstError) throw firstError;
  return {
    providers: selected.length,
    providersSucceeded,
    failedProviders: failedProviders.join(",") || null,
    failedQueries: failedQueries.join(",") || null,
    budgets: Object.entries(budgets).map(([name, budget]) => `${name}:${budget}`).join(","),
    fetched,
    imported,
    dryRun,
  };
};
