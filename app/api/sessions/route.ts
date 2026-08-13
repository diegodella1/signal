import { parseJsonBody } from "@/lib/api/body";
import { errorResponse, jsonWithRequestId, requestId, ServiceError } from "@/lib/api/errors";
import { enforceRateLimit } from "@/lib/api/rate-limit";
import { createSessionSchema } from "@/lib/domain/schemas";
import { createSession } from "@/lib/station/service";

export async function POST(request: Request) {
  const id = requestId(request);
  try {
    enforceRateLimit(request, "sessions", { limit: 20, windowMs: 60_000 });
    const parsed = createSessionSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) throw new ServiceError("VALIDATION_ERROR", "Session options are managed by SIGNAL.", 400);
    return jsonWithRequestId(await createSession(), id, { status: 201 });
  } catch (error) {
    return errorResponse(error, id);
  }
}
