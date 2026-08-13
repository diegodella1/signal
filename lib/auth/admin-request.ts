import "server-only";

import { ADMIN_COOKIE, ADMIN_CSRF_COOKIE, requireAdminCsrf, requireAdminSession } from "@/lib/auth/admin-session";

function readCookie(request: Request, name: string) {
  const source = request.headers.get("cookie") ?? "";
  for (const part of source.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return undefined;
}

export function adminTokenFromRequest(request: Request) {
  return readCookie(request, ADMIN_COOKIE);
}

export async function authorizeAdminRequest(request: Request, mutation = false) {
  const token = adminTokenFromRequest(request);
  if (!mutation) return requireAdminSession(token);
  const cookieCsrf = readCookie(request, ADMIN_CSRF_COOKIE);
  const headerCsrf = request.headers.get("x-csrf-token") ?? undefined;
  if (!cookieCsrf || cookieCsrf !== headerCsrf) return requireAdminCsrf(token, undefined);
  return requireAdminCsrf(token, headerCsrf);
}
