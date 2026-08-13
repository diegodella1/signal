import { recordAudit } from "@/lib/admin/audit";
import { updateAdminEditorial } from "@/lib/admin/catalog";
import { parseJsonBody } from "@/lib/api/body";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";
import { adminEditorialUpdateSchema, uuidSchema } from "@/lib/domain/schemas";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestID = requestId(request);
  try {
    await authorizeAdminRequest(request, true);
    const id = uuidSchema.parse((await context.params).id);
    const patch = adminEditorialUpdateSchema.parse(await parseJsonBody(request));
    const editorial = await updateAdminEditorial(id, patch);
    await recordAudit({ action: "editorial.update", entityType: "editorial", entityId: id, summary: patch, requestId: requestID });
    return jsonWithRequestId({ editorial }, requestID);
  } catch (error) {
    return errorResponse(error, requestID);
  }
}
