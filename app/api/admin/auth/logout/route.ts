import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { adminTokenFromRequest, authorizeAdminRequest } from "@/lib/auth/admin-request";
import { ADMIN_COOKIE, ADMIN_CSRF_COOKIE, cookieSettings, revokeAdminSession } from "@/lib/auth/admin-session";

export async function POST(request: Request) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request, true);
    await revokeAdminSession(adminTokenFromRequest(request));
    const response = jsonWithRequestId({ ok: true }, id);
    response.cookies.set(ADMIN_COOKIE, "", { ...cookieSettings(true), maxAge: 0 });
    response.cookies.set(ADMIN_CSRF_COOKIE, "", { ...cookieSettings(false), maxAge: 0 });
    return response;
  } catch (error) {
    return errorResponse(error, id);
  }
}
