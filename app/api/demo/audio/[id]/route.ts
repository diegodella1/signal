import { createDemoWav } from "@/lib/demo/audio";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const editorial = id.startsWith("news-") || id.startsWith("culture-");
  const wav = createDemoWav(id, editorial ? 20 : 16 + ((Number(id.split("-").at(-1)) || 1) % 3) * 2);
  return new Response(wav.buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "audio/wav",
      "Content-Length": String(wav.byteLength),
      "Cache-Control": "public, max-age=31536000, immutable",
      "Accept-Ranges": "none",
    },
  });
}
