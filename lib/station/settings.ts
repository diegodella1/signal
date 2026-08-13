import "server-only";

import type { NewsMode } from "@/lib/domain/types";
import { getPrisma } from "@/lib/db/client";
import { getEnv, isDemoMode } from "@/lib/env";
import {
  defaultEditorialProfile,
  defaultNewsVerifierPrompt,
  defaultNewsWriterPrompt,
  defaultTtsInstructions,
  type StationSettings,
  type StationSettingsUpdate,
} from "@/lib/station/default-settings";

declare global {
  var __signalStationSettings: StationSettings | undefined;
}

function defaults(): StationSettings {
  const env = getEnv();
  return {
    newsMode: "BALANCED",
    newsAutomationEnabled: false,
    operationsPaused: false,
    editorialProfile: defaultEditorialProfile,
    editorialModel: env.OPENAI_EDITORIAL_MODEL,
    newsWriterPrompt: defaultNewsWriterPrompt,
    newsVerifierPrompt: defaultNewsVerifierPrompt,
    editorialPromptVersion: 1,
    ttsModel: env.OPENAI_TTS_MODEL,
    ttsVoice: env.OPENAI_TTS_VOICE,
    ttsFallbackModel: env.OPENAI_TTS_FALLBACK_MODEL,
    ttsFallbackVoice: env.OPENAI_TTS_FALLBACK_VOICE,
    ttsInstructions: defaultTtsInstructions,
    ttsInstructionsVersion: 1,
  };
}

const toSettings = (row: StationSettings): StationSettings => ({
  newsMode: row.newsMode,
  newsAutomationEnabled: row.newsAutomationEnabled,
  operationsPaused: row.operationsPaused,
  editorialProfile: row.editorialProfile,
  editorialModel: row.editorialModel,
  newsWriterPrompt: row.newsWriterPrompt,
  newsVerifierPrompt: row.newsVerifierPrompt,
  editorialPromptVersion: row.editorialPromptVersion,
  ttsModel: row.ttsModel,
  ttsVoice: row.ttsVoice,
  ttsFallbackModel: row.ttsFallbackModel,
  ttsFallbackVoice: row.ttsFallbackVoice,
  ttsInstructions: row.ttsInstructions,
  ttsInstructionsVersion: row.ttsInstructionsVersion,
});

function createData(overrides: StationSettingsUpdate = {}) {
  const value = { ...defaults(), ...overrides };
  return {
    id: "global",
    newsMode: value.newsMode,
    newsAutomationEnabled: value.newsAutomationEnabled,
    operationsPaused: value.operationsPaused,
    editorialProfile: value.editorialProfile,
    editorialModel: value.editorialModel,
    newsWriterPrompt: value.newsWriterPrompt,
    newsVerifierPrompt: value.newsVerifierPrompt,
    editorialPromptVersion: value.editorialPromptVersion,
    ttsModel: value.ttsModel,
    ttsVoice: value.ttsVoice,
    ttsFallbackModel: value.ttsFallbackModel,
    ttsFallbackVoice: value.ttsFallbackVoice,
    ttsInstructions: value.ttsInstructions,
    ttsInstructionsVersion: value.ttsInstructionsVersion,
  };
}

export async function getStationSettings(): Promise<StationSettings> {
  if (isDemoMode()) {
    globalThis.__signalStationSettings ??= defaults();
    return toSettings(globalThis.__signalStationSettings);
  }
  const prisma = getPrisma();
  const config = await prisma.stationConfig.upsert({
    where: { id: "global" },
    create: createData(),
    update: {},
  });
  return toSettings(config);
}

export async function getStationNewsMode(): Promise<NewsMode> {
  return (await getStationSettings()).newsMode;
}

export async function updateStationSettings(input: StationSettingsUpdate): Promise<StationSettings> {
  if (isDemoMode()) {
    const current = globalThis.__signalStationSettings ?? defaults();
    const editorialChanged = ["editorialProfile", "editorialModel", "newsWriterPrompt", "newsVerifierPrompt"].some(
      (key) => key in input && input[key as keyof StationSettingsUpdate] !== current[key as keyof StationSettings],
    );
    const ttsChanged = ["ttsModel", "ttsVoice", "ttsFallbackModel", "ttsFallbackVoice", "ttsInstructions"].some(
      (key) => key in input && input[key as keyof StationSettingsUpdate] !== current[key as keyof StationSettings],
    );
    globalThis.__signalStationSettings = {
      ...current,
      ...input,
      editorialPromptVersion: current.editorialPromptVersion + (editorialChanged ? 1 : 0),
      ttsInstructionsVersion: current.ttsInstructionsVersion + (ttsChanged ? 1 : 0),
    };
    return toSettings(globalThis.__signalStationSettings);
  }

  const activeSince = new Date(Date.now() - 24 * 60 * 60 * 1_000);
  return getPrisma().$transaction(async (tx) => {
    const current = await tx.stationConfig.upsert({ where: { id: "global" }, create: createData(), update: {} });
    const editorialChanged = ["editorialProfile", "editorialModel", "newsWriterPrompt", "newsVerifierPrompt"].some(
      (key) => key in input && input[key as keyof StationSettingsUpdate] !== current[key as keyof StationSettings],
    );
    const ttsChanged = ["ttsModel", "ttsVoice", "ttsFallbackModel", "ttsFallbackVoice", "ttsInstructions"].some(
      (key) => key in input && input[key as keyof StationSettingsUpdate] !== current[key as keyof StationSettings],
    );
    const config = await tx.stationConfig.update({
      where: { id: "global" },
      data: {
        ...input,
        editorialPromptVersion: editorialChanged ? { increment: 1 } : undefined,
        ttsInstructionsVersion: ttsChanged ? { increment: 1 } : undefined,
      },
    });
    if (input.newsMode) {
      await tx.session.updateMany({ where: { lastSeenAt: { gte: activeSince } }, data: { newsMode: input.newsMode } });
    }
    return toSettings(config);
  });
}

export async function setStationNewsMode(newsMode: NewsMode) {
  return updateStationSettings({ newsMode });
}
