import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { getSignal } from "@/lib/station/service";

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const id = requestId(request);
  try {
    const { slug } = await context.params;
    const signal = await getSignal(slug);
    if (!signal) return jsonWithRequestId({ error: { code: "NOT_FOUND", message: "Signal not found.", retryable: false } }, id, { status: 404 });
    return jsonWithRequestId({ signal }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}
