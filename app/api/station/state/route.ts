import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { getStationState } from "@/lib/station/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    return jsonWithRequestId(await getStationState(), id, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error, id);
  }
}
