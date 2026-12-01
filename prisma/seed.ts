import { Prisma } from "../generated/prisma/client";
import { getPrisma } from "../lib/db/client";
import { demoCulture, demoNews, demoTracks } from "../lib/demo/fixtures";
import { defaultEditorialProfile, defaultNewsVerifierPrompt, defaultNewsWriterPrompt, defaultTtsInstructions } from "../lib/station/default-settings";
import { getEnv } from "../lib/env";
import { parseBootstrapNewsFeeds } from "../lib/news/feeds";

async function seed() {
  const prisma = getPrisma();
  for (const track of demoTracks) {
    await prisma.track.upsert({
      where: { providerId: track.providerId },
      create: {
        id: track.id, provider: "SIGNAL_DEMO", providerId: track.providerId, title: track.title, artistId: track.artistId,
        artistName: track.artistName, albumId: track.albumId, albumName: track.albumName, durationSec: 180 + (demoTracks.indexOf(track) % 3) * 20,
        streamUrl: track.streamUrl, artworkUrl: track.artworkUrl, sourceUrl: track.sourceUrl, licenseUrl: track.licenseUrl,
        licenseCode: track.licenseCode, creditLine: track.creditLine, tags: track.tags, curatorRating: track.curatorRating,
        bpm: track.bpm, energy: track.energy, brightness: track.brightness, danceability: track.danceability,
        popularity: track.popularity, visualMatchCoverage: track.visualMatchCoverage, active: true,
        rightsCheckedAt: track.rightsCheckedAt ? new Date(track.rightsCheckedAt) : null,
        metadata: { fixture: true, synthetic: true } satisfies Prisma.InputJsonValue,
      },
      update: { active: true, streamUrl: track.streamUrl, creditLine: track.creditLine, durationSec: 180 + (demoTracks.indexOf(track) % 3) * 20 },
    });
  }

  for (const item of [...demoNews, ...demoCulture]) {
    await prisma.editorialItem.upsert({
      where: { id: item.id },
      create: {
        id: item.id, kind: item.kind, franchise: item.franchise, slug: item.slug, status: "REVIEW", title: item.title,
        dek: item.dek, hook: item.hook, radioScript: item.radioScript, webBodyMd: item.webBodyMd,
        socialScript: item.socialScript, socialCaption: item.socialCaption,
        shotList: (item.shotList ?? []) as Prisma.InputJsonValue, topics: item.topics, score: item.score, confidence: item.confidence,
        sensitivity: item.sensitivity, evergreen: item.evergreen ?? false, validFrom: new Date(item.validFrom),
        expiresAt: item.expiresAt ? new Date(item.expiresAt) : null, sourceClaims: (item.sourceClaims ?? []) as Prisma.InputJsonValue,
        scoreComponents: { fixture: true } satisfies Prisma.InputJsonValue,
      },
      update: {},
    });
  }

  for (const [key, enabled] of Object.entries({ news: true, culture: true, analytics: false })) {
    await prisma.featureFlag.upsert({ where: { key }, create: { key, enabled }, update: {} });
  }
  await prisma.stationConfig.upsert({
    where: { id: "global" },
    create: {
      id: "global",
      newsMode: "BALANCED",
      newsAutomationEnabled: false,
      operationsPaused: false,
      editorialProfile: defaultEditorialProfile,
      editorialModel: getEnv().OPENAI_EDITORIAL_MODEL,
      newsWriterPrompt: defaultNewsWriterPrompt,
      newsVerifierPrompt: defaultNewsVerifierPrompt,
      ttsModel: getEnv().OPENAI_TTS_MODEL,
      ttsVoice: getEnv().OPENAI_TTS_VOICE,
      ttsFallbackModel: getEnv().OPENAI_TTS_FALLBACK_MODEL,
      ttsFallbackVoice: getEnv().OPENAI_TTS_FALLBACK_VOICE,
      ttsInstructions: defaultTtsInstructions,
    },
    update: {},
  });
  const configuredFeeds = parseBootstrapNewsFeeds(getEnv().NEWS_FEEDS_JSON);
  if (await prisma.newsFeed.count() === 0 && configuredFeeds.length > 0) {
    await prisma.newsFeed.createMany({ data: configuredFeeds, skipDuplicates: true });
  }
  console.info(JSON.stringify({ seeded: { tracks: demoTracks.length, editorial: demoNews.length + demoCulture.length, featureFlags: 3, newsFeeds: configuredFeeds.length }, note: "Declared fixtures remain REVIEW. Automatic NEWS starts disabled until the owner reviews profile, prompts and sources." }));
}

seed().finally(async () => getPrisma().$disconnect());
