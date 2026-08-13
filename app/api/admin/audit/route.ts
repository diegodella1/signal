import { listAudit } from "@/lib/admin/audit";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request);
    return jsonWithRequestId({ audit: await listAudit() }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}
