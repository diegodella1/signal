import { listAdminVisuals } from "@/lib/admin/catalog";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request);
    const search = new URL(request.url).searchParams.get("search")?.slice(0, 100) ?? "";
    return jsonWithRequestId({ visuals: await listAdminVisuals(search) }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}
