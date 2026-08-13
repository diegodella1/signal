import { errorResponse, jsonWithRequestId, requestId, ServiceError } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";
import { getPrisma } from "@/lib/db/client";
import { isDemoMode } from "@/lib/env";

export async function GET(request: Request) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request);
    if (isDemoMode()) return jsonWithRequestId({ jobs: [] }, id);
    const jobs = await getPrisma().jobRun.findMany({ orderBy: { startedAt: "desc" }, take: 100 });
    return jsonWithRequestId({ jobs: jobs.map((job) => ({ ...job, startedAt: job.startedAt.toISOString(), finishedAt: job.finishedAt?.toISOString() ?? null })) }, id);
  } catch (error) {
    return errorResponse(error, id);
  }
}

export function unsupportedMethod() { throw new ServiceError("METHOD_NOT_ALLOWED", "Method not allowed.", 405); }
