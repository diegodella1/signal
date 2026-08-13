import { parseJsonBody } from "@/lib/api/body";
import { errorResponse, jsonWithRequestId, requestId, ServiceError } from "@/lib/api/errors";
import { enforceRateLimit } from "@/lib/api/rate-limit";
import { analyticsEventSchema } from "@/lib/domain/schemas";
import { recordAnalytics } from "@/lib/station/service";

export async function POST(request: Request) {
  const id = requestId(request);
  try {
    enforceRateLimit(request, "events", { limit: 120, windowMs: 60_000 });
    const parsed = analyticsEventSchema.safeParse(await parseJsonBody(request, 8_192));
    if (!parsed.success) throw new ServiceError("VALIDATION_ERROR", "Invalid analytics event.", 400);
    return jsonWithRequestId(await recordAnalytics(parsed.data), id, { status: 202 });
  } catch (error) {
    return errorResponse(error, id);
  }
}
