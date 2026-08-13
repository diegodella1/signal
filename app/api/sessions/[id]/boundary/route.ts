import { parseJsonBody } from "@/lib/api/body";
import { errorResponse, requestId, ServiceError } from "@/lib/api/errors";
import { enforceRateLimit } from "@/lib/api/rate-limit";
import { boundaryRequestSchema, uuidSchema } from "@/lib/domain/schemas";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = requestId(request);
  try {
    enforceRateLimit(request, "boundary", { limit: 120, windowMs: 60_000 });
    const params = await context.params;
    if (!uuidSchema.safeParse(params.id).success) throw new ServiceError("VALIDATION_ERROR", "Invalid session ID.", 400);
    const parsed = boundaryRequestSchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) throw new ServiceError("VALIDATION_ERROR", "Invalid boundary event.", 400);
    if (Math.abs(Date.now() - new Date(parsed.data.finishedAt).getTime()) > 10 * 60_000) {
      throw new ServiceError("STALE_BOUNDARY", "Boundary event is stale; refresh station state.", 409, true);
    }
    throw new ServiceError(
      "GLOBAL_SIGNAL_ONLY",
      "Playback boundaries are controlled by SIGNAL's global timeline. Refresh station state to rejoin live.",
      409,
      true,
    );
  } catch (error) {
    return errorResponse(error, id);
  }
}
