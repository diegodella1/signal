import { listAdminEditorial } from "@/lib/admin/catalog";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request);
    return jsonWithRequestId({ editorial: await listAdminEditorial() }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}
