import { handleCron } from "@/lib/jobs/http";
export const maxDuration = 180;
export async function POST(request: Request) { return handleCron(request, "ingest-visuals"); }
