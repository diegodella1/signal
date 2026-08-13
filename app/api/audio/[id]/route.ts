import { createClient } from "@supabase/supabase-js";
import { errorResponse, requestId, ServiceError } from "@/lib/api/errors";
import { getPrisma } from "@/lib/db/client";
import { getEnv, isDemoMode } from "@/lib/env";
import { uuidSchema } from "@/lib/domain/schemas";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = requestId(request);
  try {
    if (isDemoMode()) throw new ServiceError("NOT_FOUND", "Audio asset not found.", 404);
    const env = getEnv();
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new ServiceError("STORAGE_UNAVAILABLE", "Audio storage is unavailable.", 503, true);
    }
    const params = await context.params;
    const assetId = uuidSchema.safeParse(params.id);
    if (!assetId.success) throw new ServiceError("NOT_FOUND", "Audio asset not found.", 404);
    const asset = await getPrisma().audioAsset.findUnique({ where: { id: assetId.data } });
    if (!asset) throw new ServiceError("NOT_FOUND", "Audio asset not found.", 404);
    const supabase = createClient(env.SUPABASE_INTERNAL_URL ?? env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.storage
      .from(env.SUPABASE_TTS_BUCKET)
      .createSignedUrl(asset.storagePath, 120);
    if (error || !data.signedUrl) throw new ServiceError("STORAGE_UNAVAILABLE", "Audio storage is unavailable.", 503, true);
    const signedUrl = new URL(data.signedUrl);
    const publicOrigin = new URL(env.SUPABASE_URL);
    signedUrl.protocol = publicOrigin.protocol;
    signedUrl.host = publicOrigin.host;
    return Response.redirect(signedUrl, 302);
  } catch (error) {
    return errorResponse(error, id);
  }
}
