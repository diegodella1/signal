import { importTracks } from "@/lib/admin/catalog";
import { recordAudit } from "@/lib/admin/audit";
import { parseJsonBody } from "@/lib/api/body";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";
import { adminTrackDiscoverySchema } from "@/lib/domain/schemas";
import { JamendoProvider } from "@/lib/providers/jamendo";
import { assertOperationsActive } from "@/lib/station/operations";

export async function POST(request: Request) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request, true);
    const input = adminTrackDiscoverySchema.parse(await parseJsonBody(request, 2_000));
    await assertOperationsActive();
    const tracks = await new JamendoProvider().featuredMix(input.limit);
    const result = await importTracks(tracks, false);
    await recordAudit({
      action: "track.discover",
      entityType: "track",
      summary: { strategy: "jamendo_featured_mix", requested: input.limit, discovered: tracks.length, ...result },
      requestId: id,
    });
    return jsonWithRequestId({ result: { ...result, discovered: tracks.length } }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}
