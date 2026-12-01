import { recordAudit } from "@/lib/admin/audit";
import { listAdminEditorial, transitionEditorial } from "@/lib/admin/catalog";
import { parseJsonBody } from "@/lib/api/body";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";
import { editorialActionSchema, uuidSchema } from "@/lib/domain/schemas";
import { runJob } from "@/lib/jobs/runner";
import { assertOperationsActive } from "@/lib/station/operations";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestID = requestId(request);
  try {
    await authorizeAdminRequest(request, true);
    const id = uuidSchema.parse((await context.params).id);
    const input = editorialActionSchema.parse(await parseJsonBody(request));
    if (input.action === "generate_tts") await assertOperationsActive();
    let editorial = await transitionEditorial(id, input.action);
    if (input.action === "generate_tts") {
      await runJob("generate-tts", { idempotencyKey: `admin:generate-tts:${id}:${Date.now()}`, dryRun: false, batchSize: 1, targetId: id });
      editorial = (await listAdminEditorial()).find((item) => item.id === id) ?? editorial;
    }
    await recordAudit({ action: `editorial.${input.action}`, entityType: "editorial", entityId: id, summary: { reason: input.reason }, requestId: requestID });
    return jsonWithRequestId({ editorial }, requestID);
  } catch (error) {
    return errorResponse(error, requestID);
  }
}
