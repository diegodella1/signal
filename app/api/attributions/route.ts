import { errorResponse, jsonWithRequestId, requestId, ServiceError } from "@/lib/api/errors";
import { getAttributions } from "@/lib/station/service";
import { uuidSchema } from "@/lib/domain/schemas";

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    const url = new URL(request.url);
    const input = {
      trackId: url.searchParams.get("trackId") ?? undefined,
      visualId: url.searchParams.get("visualId") ?? undefined,
      editorialId: url.searchParams.get("editorialId") ?? undefined,
    };
    if (!input.trackId && !input.visualId && !input.editorialId) {
      throw new ServiceError("VALIDATION_ERROR", "At least one attribution ID is required.", 400);
    }
    for (const value of Object.values(input)) {
      if (value && !uuidSchema.safeParse(value).success) throw new ServiceError("VALIDATION_ERROR", "Attribution IDs must be UUIDs.", 400);
    }
    return jsonWithRequestId(await getAttributions(input), id);
  } catch (error) {
    return errorResponse(error, id);
  }
}
