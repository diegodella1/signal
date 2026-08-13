import { jsonWithRequestId, requestId } from "@/lib/api/errors";
import { getLiveHudData } from "@/lib/live/hud-data";

export async function GET(request: Request) {
  return jsonWithRequestId(await getLiveHudData(), requestId(request), {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=1800" },
  });
}
