import { ServiceError } from "@/lib/api/errors";

export async function parseJsonBody(request: Request, maxBytes = 16_384): Promise<unknown> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > maxBytes) throw new ServiceError("BODY_TOO_LARGE", "Request body is too large.", 413);
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw new ServiceError("BODY_TOO_LARGE", "Request body is too large.", 413);
  }
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new ServiceError("INVALID_JSON", "Request body must be valid JSON.", 400);
  }
}
