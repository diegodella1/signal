import { createDemoWav } from "@/lib/demo/audio";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const durationSec = id.startsWith("news-")
    ? 18
    : id.startsWith("culture-")
      ? 20
      : 16 + ((Number(id.split("-").at(-1)) || 1) % 3) * 2;
  const wav = createDemoWav(id, durationSec);
  return new Response(wav.buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "audio/wav",
      "Content-Length": String(wav.byteLength),
      "Cache-Control": "public, max-age=31536000, immutable",
      "Accept-Ranges": "none",
    },
  });
}
