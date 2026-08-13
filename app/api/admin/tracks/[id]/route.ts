import { recordAudit } from "@/lib/admin/audit";
import { updateAdminTrack } from "@/lib/admin/catalog";
import { parseJsonBody } from "@/lib/api/body";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";
import { adminTrackUpdateSchema, uuidSchema } from "@/lib/domain/schemas";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestID = requestId(request);
  try {
    await authorizeAdminRequest(request, true);
    const id = uuidSchema.parse((await context.params).id);
    const patch = adminTrackUpdateSchema.parse(await parseJsonBody(request));
    const track = await updateAdminTrack(id, patch);
    await recordAudit({ action: "track.update", entityType: "track", entityId: id, summary: patch, requestId: requestID });
    return jsonWithRequestId({ track }, requestID);
  } catch (error) {
    return errorResponse(error, requestID);
  }
}
