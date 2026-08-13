import { getPrisma } from "@/lib/db/client";
import { getEnv, isDemoMode } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const env = getEnv();
  const dependencies = {
    database: isDemoMode() ? "demo" : "unknown",
    storage: env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY ? "configured" : "not_configured",
    jamendo: env.JAMENDO_CLIENT_ID ? "configured" : "not_configured",
    openai: env.OPENAI_API_KEY ? "configured" : "not_configured",
  };
  if (!isDemoMode()) {
    try {
      await getPrisma().$queryRaw`SELECT 1`;
      dependencies.database = "ok";
    } catch {
      dependencies.database = "error";
    }
  }
  const healthy = dependencies.database === "ok" || dependencies.database === "demo";
  return Response.json(
    { status: healthy ? "ok" : "degraded", mode: isDemoMode() ? "demo" : "production", dependencies },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
