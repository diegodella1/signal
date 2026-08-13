import type { NewsHeadline } from "@/lib/domain/types";

type HeadlineDocument = {
  id: string;
  title: string;
  publisher: string;
  publishedAt: Date | null;
  retrievedAt: Date;
};

type HeadlineOptions = {
  now?: Date;
  limit?: number;
  maxPerPublisher?: number;
};

const ignoredPublishers = new Set(["nasa"]);

const blockedPatterns = [
  /^(watch|video|in pictures|photos?|quiz):/i,
  /\b(wedding|marries|married|celebrity|k-pop|baby shark|human fridges?|recipe|fashion|beauty|travel tips?)\b/i,
  /\b(nba|nfl|lakers|football|soccer|cricket|tennis|formula ?1|grand prix|world cup)\b/i,
  /\b(actor|actress|singer|album|movie|film|tv show|reality show)\b/i,
];

const impactSignals: Array<[RegExp, number]> = [
  [/\b(war|invasion|airstrikes?|missiles?|military|ceasefire|conflict|attacks?|violence|hostages?|coup|terror|security council)\b/i, 4.2],
  [/\b(killed|deaths?|deadly|casualties|displacement|displaced|humanitarian|refugees?|migrants?|famine|aid warehouses?)\b/i, 4],
  [/\b(earthquakes?|floods?|wildfires?|cyclones?|hurricanes?|disasters?|cholera|ebola|outbreak|epidemic|vaccines?|who chief)\b/i, 4],
  [/\b(elections?|government|presidents?|prime ministers?|parliament|cabinet|court|law|death penalty|executive order|leadership challenge)\b/i, 3.4],
  [/\b(diplomatic|diplomacy|ambassadors?|sanctions?|treaty|summit|nato|united nations|\bun\b|blockade|peacekeepers?)\b/i, 3.4],
  [/\b(inflation|interest rates?|economy|economic|trade|tariffs?|supply chain|grain export|oil spill|energy prices?|unemployment)\b/i, 3.1],
  [/\b(climate|emissions?|global warming|temperature record|warmest|drought|water levels?)\b/i, 3.1],
  [/\b(human rights?|women.*public life|abuses?|civilian|settlers?|immigration|online information risks?|disability support)\b/i, 3],
  [/\b(cyberattacks?|artificial intelligence|\bai standards?\b|nuclear|public health)\b/i, 2.7],
];

const stopWords = new Set([
  "the", "and", "for", "with", "from", "that", "this", "after", "into", "over", "says", "amid", "against",
]);

const normalizeHeadline = (value: string) =>
  value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const titleTokens = (value: string) => new Set(
  normalizeHeadline(value).split(" ").filter((word) => word.length > 2 && !stopWords.has(word)),
);

function titleSimilarity(left: string, right: string) {
  const a = titleTokens(left);
  const b = titleTokens(right);
  if (!a.size || !b.size) return 0;
  const overlap = [...a].filter((token) => b.has(token)).length;
  return overlap / (a.size + b.size - overlap);
}

export function worldNewsScore(document: HeadlineDocument, now: Date) {
  const title = document.title.replace(/\s+/g, " ").trim();
  if (!title || ignoredPublishers.has(document.publisher.trim().toLowerCase())) return Number.NEGATIVE_INFINITY;
  if (blockedPatterns.some((pattern) => pattern.test(title))) return Number.NEGATIVE_INFINITY;

  const impact = impactSignals.reduce((score, [pattern, weight]) => score + (pattern.test(title) ? weight : 0), 0);
  if (impact < 2.7) return Number.NEGATIVE_INFINITY;

  const timestamp = document.publishedAt ?? document.retrievedAt;
  const ageHours = Math.max(0, (now.getTime() - timestamp.getTime()) / 3_600_000);
  const recency = Math.max(0, 1.5 - ageHours / 48);
  const explainerPenalty = /^(why|how|what)\b/i.test(title) ? 0.8 : 0;
  return impact + recency - explainerPenalty;
}

export function selectNewsHeadlines(
  documents: HeadlineDocument[],
  options: HeadlineOptions = {},
): NewsHeadline[] {
  const now = options.now ?? new Date();
  const limit = options.limit ?? 8;
  const maxPerPublisher = options.maxPerPublisher ?? 3;
  const candidates = documents
    .map((document) => ({ document, score: worldNewsScore(document, now) }))
    .filter((candidate) => Number.isFinite(candidate.score))
    .sort((left, right) => right.score - left.score);
  const publisherCounts = new Map<string, number>();
  const selected: Array<{ document: HeadlineDocument; score: number }> = [];

  while (selected.length < limit) {
    const next = candidates
      .filter(({ document }) => (publisherCounts.get(document.publisher) ?? 0) < maxPerPublisher)
      .filter(({ document }) => selected.every((item) => titleSimilarity(item.document.title, document.title) < 0.58))
      .sort((left, right) => {
        const leftPenalty = (publisherCounts.get(left.document.publisher) ?? 0) * 1.25;
        const rightPenalty = (publisherCounts.get(right.document.publisher) ?? 0) * 1.25;
        return (right.score - rightPenalty) - (left.score - leftPenalty);
      })[0];
    if (!next) break;

    selected.push(next);
    publisherCounts.set(next.document.publisher, (publisherCounts.get(next.document.publisher) ?? 0) + 1);
    candidates.splice(candidates.indexOf(next), 1);
  }

  return selected.map(({ document }) => ({
    id: document.id,
    title: document.title.replace(/\s+/g, " ").trim(),
    publisher: document.publisher.replace(/\s+/g, " ").trim(),
    publishedAt: document.publishedAt?.toISOString() ?? null,
  }));
}
