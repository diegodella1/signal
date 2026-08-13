import { recordAudit } from "@/lib/admin/audit";
import { updateFeatureFlag } from "@/lib/admin/catalog";
import { parseJsonBody } from "@/lib/api/body";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";
import { featureFlagUpdateSchema } from "@/lib/domain/schemas";

export async function PATCH(request: Request) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request, true);
    const input = featureFlagUpdateSchema.parse(await parseJsonBody(request));
    const flag = await updateFeatureFlag(input.key, input.enabled);
    await recordAudit({ action: "feature_flag.update", entityType: "feature_flag", entityId: input.key, summary: input, requestId: id });
    return jsonWithRequestId({ flag }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}
