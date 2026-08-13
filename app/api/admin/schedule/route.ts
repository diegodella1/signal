import { recordAudit } from "@/lib/admin/audit";
import { listAdminSchedule, replaceAdminSchedule } from "@/lib/admin/catalog";
import { parseJsonBody } from "@/lib/api/body";
import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";
import { scheduleOrderSchema } from "@/lib/domain/schemas";

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request);
    return jsonWithRequestId({ schedule: await listAdminSchedule() }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}

export async function PUT(request: Request) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request, true);
    const input = scheduleOrderSchema.parse(await parseJsonBody(request, 64_000));
    const schedule = await replaceAdminSchedule(input.trackIds);
    await recordAudit({ action: "schedule.replace", entityType: "schedule", summary: { trackIds: input.trackIds }, requestId: id });
    return jsonWithRequestId({ schedule }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}
