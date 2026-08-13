import "server-only";

import { errorResponse, jsonWithRequestId, requestId } from "@/lib/api/errors";
import { authorizeCron, cronInput } from "@/lib/jobs/auth";
import { runJob } from "@/lib/jobs/runner";
import type { JobName } from "@/lib/jobs/types";

const cadences: Record<JobName, number> = { "refresh-schedule": 15, "ingest-news": 10, "build-news": 15, "generate-tts": 10, "ingest-visuals": 1440, cleanup: 1440 };

export async function handleCron(request: Request, name: JobName) {
  const id = requestId(request);
  try {
    authorizeCron(request);
    const input = cronInput(request, name, cadences[name]);
    const result = await runJob(name, input);
    return jsonWithRequestId({ job: result }, id, { status: result.status === "FAILED" ? 500 : 200 });
  } catch (error) {
    return errorResponse(error, id);
  }
}
