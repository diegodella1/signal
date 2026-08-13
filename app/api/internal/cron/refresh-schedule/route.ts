import { handleCron } from "@/lib/jobs/http";
export const maxDuration = 60;
export async function POST(request: Request) { return handleCron(request, "refresh-schedule"); }
