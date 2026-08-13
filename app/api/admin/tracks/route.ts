import { importTracks, listAdminTracks } from "@/lib/admin/catalog";
import { recordAudit } from "@/lib/admin/audit";
import { parseJsonBody } from "@/lib/api/body";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";
import { adminTrackImportSchema } from "@/lib/domain/schemas";
import { JamendoProvider } from "@/lib/providers/jamendo";
import { assertOperationsActive } from "@/lib/station/operations";

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request);
    const search = new URL(request.url).searchParams.get("search")?.slice(0, 100) ?? "";
    return jsonWithRequestId({ tracks: await listAdminTracks(search) }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}

export async function POST(request: Request) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request, true);
    const input = adminTrackImportSchema.parse(await parseJsonBody(request, 16_000));
    await assertOperationsActive();
    const tracks = await new JamendoProvider().tracksByIds(input.providerIds);
    const result = await importTracks(tracks, input.activate);
    await recordAudit({ action: "track.import", entityType: "track", summary: { requested: input.providerIds.length, ...result }, requestId: id });
    return jsonWithRequestId({ result }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}
