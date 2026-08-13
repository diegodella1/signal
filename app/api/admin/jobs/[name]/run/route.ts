import { recordAudit } from "@/lib/admin/audit";
import { errorResponse, jsonWithRequestId, requestId, ServiceError } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";
import { runJob } from "@/lib/jobs/runner";
import { jobNames, type JobName } from "@/lib/jobs/types";

export async function POST(request: Request, context: { params: Promise<{ name: string }> }) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request, true);
    const name = (await context.params).name as JobName;
    if (!jobNames.includes(name)) throw new ServiceError("JOB_NOT_FOUND", "Unknown job.", 404);
    const result = await runJob(name, { idempotencyKey: `admin:${name}:${Date.now()}`, dryRun: false });
    await recordAudit({ action: "job.run", entityType: "job", entityId: name, summary: { status: result.status }, requestId: id });
    return jsonWithRequestId({ job: result }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}
