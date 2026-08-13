import { recordAudit } from "@/lib/admin/audit";
import { updateAdminVisual } from "@/lib/admin/catalog";
import { parseJsonBody } from "@/lib/api/body";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";
import { adminVisualUpdateSchema, uuidSchema } from "@/lib/domain/schemas";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestID = requestId(request);
  try {
    await authorizeAdminRequest(request, true);
    const id = uuidSchema.parse((await context.params).id);
    const patch = adminVisualUpdateSchema.parse(await parseJsonBody(request));
    const visual = await updateAdminVisual(id, patch);
    await recordAudit({ action: "visual.update", entityType: "visual", entityId: id, summary: patch, requestId: requestID });
    return jsonWithRequestId({ visual }, requestID);
  } catch (error) {
    return errorResponse(error, requestID);
  }
}
