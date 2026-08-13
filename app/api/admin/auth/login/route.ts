import { loginSchema } from "@/lib/domain/schemas";
import { createAdminSession, ADMIN_COOKIE, ADMIN_CSRF_COOKIE, cookieSettings } from "@/lib/auth/admin-session";
import { parseJsonBody } from "@/lib/api/body";
import { enforceRateLimit } from "@/lib/api/rate-limit";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";

export async function POST(request: Request) {
  const id = requestId(request);
  try {
    enforceRateLimit(request, "admin-login", { limit: 5, windowMs: 15 * 60_000 });
    const body = loginSchema.parse(await parseJsonBody(request, 1_024));
    const session = await createAdminSession(body.password);
    const response = jsonWithRequestId({ ok: true, csrf: session.csrf, expiresAt: session.expiresAt.toISOString() }, id);
    response.cookies.set(ADMIN_COOKIE, session.token, cookieSettings(true));
    response.cookies.set(ADMIN_CSRF_COOKIE, session.csrf, cookieSettings(false));
    return response;
  } catch (error) {
    return errorResponse(error, id);
  }
}
