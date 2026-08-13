import type { Track, VisualAsset, VisualProviderName } from "@/lib/domain/types";
import { canDisplayVisual } from "@/lib/rights/gates";

export type VisualHistoryEntry = {
  visualId: string;
  creator?: string | null;
  provider: VisualProviderName;
  occurredAt: string;
};

const affinities: Record<string, string[]> = {
  ambient: ["cosmic", "contemplative", "serene", "organic"],
  jazz: ["urban", "photography", "geometric", "intimate"],
  electronic: ["design", "architecture", "cosmic", "geometric"],
  acoustic: ["organic", "intimate", "landscape", "serene"],
  classical: ["monumental", "architecture", "contemplative"],
  rock: ["urban", "dramatic", "photography"],
};

const providerShareLimits: Partial<Record<VisualProviderName, number>> = {
  NASA: 0.15,
  AIC: 0.65,
  MET: 0.65,
};

const overlap = (left: string[], right: string[]) => {
  if (left.length === 0 || right.length === 0) return 0;
  const rightSet = new Set(right.map((value) => value.toLowerCase()));
  return left.filter((value) => rightSet.has(value.toLowerCase())).length / Math.max(left.length, 1);
};

function visualScore(track: Track, visual: VisualAsset, freshness: number): number {
  const affinityTags = track.tags.flatMap((tag) => affinities[tag.toLowerCase()] ?? []);
  const visualTags = [...visual.tags, ...visual.moodTags];
  const mood = Math.max(overlap(affinityTags, visualTags), overlap(track.tags, visualTags));
  const energy = track.energy == null || visual.visualEnergy == null ? 0.5 : 1 - Math.abs(track.energy - visual.visualEnergy);
  const brightness = track.brightness == null || visual.brightness == null ? 0.5 : 1 - Math.abs(track.brightness - visual.brightness);
  const genreSubject = overlap(affinityTags, visualTags);
  return 0.25 * mood + 0.2 * energy + 0.15 * brightness + 0.15 * genreSubject + 0.2 * 0.5 + 0.05 * freshness;
}

export function chooseVisual(input: {
  track: Track;
  visuals: VisualAsset[];
  history: VisualHistoryEntry[];
  now?: Date;
  random?: () => number;
}): VisualAsset {
  const now = input.now ?? new Date();
  const random = input.random ?? Math.random;
  const recentHour = input.history.filter(
    (event) => now.getTime() - new Date(event.occurredAt).getTime() < 60 * 60 * 1_000,
  );
  const providerCounts = recentHour.reduce<Record<string, number>>((counts, event) => {
    counts[event.provider] = (counts[event.provider] ?? 0) + 1;
    return counts;
  }, {});

  const eligible = input.visuals.filter((visual) => {
    if (!canDisplayVisual(visual).allowed) return false;
    const repeatedAsset = input.history.some(
      (event) => event.visualId === visual.id && now.getTime() - new Date(event.occurredAt).getTime() < 24 * 60 * 60 * 1_000,
    );
    const repeatedCreator = visual.creator
      ? input.history.some(
          (event) => event.creator === visual.creator && now.getTime() - new Date(event.occurredAt).getTime() < 45 * 60 * 1_000,
        )
      : false;
    const prospectiveProviderShare = recentHour.length === 0
      ? 0
      : ((providerCounts[visual.provider] ?? 0) + 1) / (recentHour.length + 1);
    const providerShareLimit = providerShareLimits[visual.provider] ?? 0.5;
    return !repeatedAsset && !repeatedCreator && prospectiveProviderShare <= providerShareLimit;
  });

  const cooldownEligible = input.visuals.filter((visual) => {
    if (!canDisplayVisual(visual).allowed) return false;
    const repeatedAsset = input.history.some(
      (event) => event.visualId === visual.id && now.getTime() - new Date(event.occurredAt).getTime() < 24 * 60 * 60 * 1_000,
    );
    const repeatedCreator = visual.creator
      ? input.history.some((event) => event.creator === visual.creator && now.getTime() - new Date(event.occurredAt).getTime() < 45 * 60 * 1_000)
      : false;
    return !repeatedAsset && !repeatedCreator;
  });
  const museumCooldownEligible = cooldownEligible.filter((visual) => visual.provider !== "NASA");
  const candidates = eligible.length > 0
    ? eligible
    : museumCooldownEligible.length > 0
      ? museumCooldownEligible
      : cooldownEligible.length > 0
      ? cooldownEligible
      : input.visuals.filter((visual) => canDisplayVisual(visual).allowed);
  if (candidates.length === 0) throw new Error("NO_SAFE_VISUALS");

  const scored = candidates
    .map((visual) => ({ visual, score: visualScore(input.track, visual, 1) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  const total = scored.reduce((sum, candidate) => sum + Math.max(0.01, candidate.score), 0);
  let cursor = Math.max(0, Math.min(0.999999, random())) * total;
  for (const candidate of scored) {
    cursor -= Math.max(0.01, candidate.score);
    if (cursor <= 0) return candidate.visual;
  }
  return scored[0]!.visual;
}

export function chooseVisualSequence(input: {
  track: Track;
  visuals: VisualAsset[];
  history: VisualHistoryEntry[];
  count: number;
  now?: Date;
  random?: () => number;
}) {
  const now = input.now ?? new Date();
  const history = [...input.history];
  const sequence: VisualAsset[] = [];
  for (let index = 0; index < Math.min(10, Math.max(1, input.count)); index += 1) {
    try {
      const visual = chooseVisual({ ...input, history, now: new Date(now.getTime() + index * 35_000) });
      sequence.push(visual);
      history.push({
        visualId: visual.id,
        creator: visual.creator,
        provider: visual.provider,
        occurredAt: new Date(now.getTime() + index * 35_000).toISOString(),
      });
    } catch {
      break;
    }
  }
  return sequence;
}
