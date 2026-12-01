import { recordAudit } from "@/lib/admin/audit";
import { parseJsonBody } from "@/lib/api/body";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";
import { adminNewsFeedUpdateSchema, uuidSchema } from "@/lib/domain/schemas";
import { updateAdminNewsFeed } from "@/lib/news/feeds";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestID = requestId(request);
  try {
    await authorizeAdminRequest(request, true);
    const id = uuidSchema.parse((await context.params).id);
    const input = adminNewsFeedUpdateSchema.parse(await parseJsonBody(request));
    const feed = await updateAdminNewsFeed(id, input);
    await recordAudit({ action: "news_feed.update", entityType: "news_feed", entityId: id, summary: input, requestId: requestID });
    return jsonWithRequestId({ feed }, requestID);
  } catch (error) {
    return errorResponse(error, requestID);
  }
}
