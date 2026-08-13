import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    const session = await authorizeAdminRequest(request);
    return jsonWithRequestId({ authenticated: true, expiresAt: session.expiresAt.toISOString() }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}
