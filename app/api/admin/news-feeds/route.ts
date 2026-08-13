import { recordAudit } from "@/lib/admin/audit";
import { parseJsonBody } from "@/lib/api/body";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";
import { adminNewsFeedCreateSchema } from "@/lib/domain/schemas";
import { createAdminNewsFeed, listAdminNewsFeeds } from "@/lib/news/feeds";

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request);
    return jsonWithRequestId({ feeds: await listAdminNewsFeeds() }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}

export async function POST(request: Request) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request, true);
    const input = adminNewsFeedCreateSchema.parse(await parseJsonBody(request));
    const feed = await createAdminNewsFeed(input);
    await recordAudit({ action: "news_feed.create", entityType: "news_feed", entityId: feed.id, summary: input, requestId: id });
    return jsonWithRequestId({ feed }, id, { status: 201 });
  } catch (error) {
    return errorResponse(error, id);
  }
}
