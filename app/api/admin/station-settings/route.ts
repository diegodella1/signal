import { recordAudit } from "@/lib/admin/audit";
import { parseJsonBody } from "@/lib/api/body";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";
import { stationSettingsUpdateSchema } from "@/lib/domain/schemas";
import { updateStationSettings } from "@/lib/station/settings";

export async function PATCH(request: Request) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request, true);
    const input = stationSettingsUpdateSchema.parse(await parseJsonBody(request));
    const settings = await updateStationSettings(input);
    const action = input.operationsPaused === undefined
      ? "station.settings.update"
      : input.operationsPaused
        ? "station.full_stop.engage"
        : "station.full_stop.release";
    await recordAudit({
      action,
      entityType: "station_config",
      entityId: "global",
      summary: {
        fields: Object.keys(input),
        operationsPaused: input.operationsPaused,
        editorialProfileCharacters: input.editorialProfile?.length,
        writerPromptCharacters: input.newsWriterPrompt?.length,
        verifierPromptCharacters: input.newsVerifierPrompt?.length,
        voiceInstructionsCharacters: input.ttsInstructions?.length,
      },
      requestId: id,
    });
    return jsonWithRequestId({ settings }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}
