import { NextResponse } from "next/server";
import { getAdminVisual } from "@/lib/admin/catalog";
import { errorResponse, requestId } from "@/lib/api/errors";
import { authorizeAdminRequest } from "@/lib/auth/admin-request";
import { uuidSchema } from "@/lib/domain/schemas";
import { fetchVisualImage, visualImageCandidates } from "@/lib/visuals/delivery";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = requestId(request);
  try {
    await authorizeAdminRequest(request);
    const visualId = uuidSchema.parse((await context.params).id);
    const visual = await getAdminVisual(visualId);
    const local = visualImageCandidates(visual).find((candidate) => candidate.startsWith("/"));
    if (local) return NextResponse.redirect(new URL(local, request.url), 307);

    const upstream = await fetchVisualImage(visual);
    if (!upstream?.body) {
      return new NextResponse(null, {
        status: 404,
        headers: { "Cache-Control": "private, no-store", "X-Signal-Visual-Status": "unavailable" },
      });
    }
    const headers = new Headers({
      "Cache-Control": "private, max-age=3600, stale-while-revalidate=86400",
      "Content-Type": upstream.headers.get("content-type") ?? "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "X-Signal-Visual-Status": "available",
    });
    const etag = upstream.headers.get("etag");
    if (etag) headers.set("ETag", etag);
    return new NextResponse(upstream.body, { status: 200, headers });
  } catch (error) {
    return errorResponse(error, id);
  }
}
