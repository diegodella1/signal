const baseUrl = (process.env.SIGNAL_BASE_URL ?? "https://signal.diegodella.ar").replace(/\/$/, "");

async function json(path, init) {
  const response = await fetch(`${baseUrl}${path}`, { signal: AbortSignal.timeout(15_000), ...init });
  const body = await response.json();
  if (!response.ok) throw new Error(`${path} returned ${response.status}: ${JSON.stringify(body)}`);
  return body;
}

const health = await json("/api/health");
if (health.status !== "ok") throw new Error(`Health is ${health.status}.`);
const station = await json("/api/station/state");
if (!station.current?.segmentId || !station.next?.segmentId || !station.current.visuals?.length) throw new Error("Global station manifest is incomplete.");
await json("/api/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
await new Promise((resolve) => setTimeout(resolve, 150));
const stationAgain = await json("/api/station/state");
if (stationAgain.current.segmentId === station.current.segmentId && stationAgain.current.offsetSec < station.current.offsetSec) {
  throw new Error("Global station offset moved backwards.");
}
const currentId = station.current.type === "music" ? station.current.track.id : station.current.item.id;
const attributionQuery = station.current.type === "music" ? `trackId=${currentId}` : `editorialId=${currentId}`;
const attribution = await json(`/api/attributions?${attributionQuery}&visualId=${station.current.visuals[0].id}`);
if (!attribution.visual?.creditLine) throw new Error("Visual attribution is incomplete.");
if (station.current.type === "music" && !attribution.track?.creditLine) throw new Error("Track attribution is incomplete.");
if (station.current.type === "editorial" && !attribution.editorial?.title) throw new Error("Editorial attribution is incomplete.");
const source = station.current.type === "music" ? station.current.track.streamUrl : station.current.item.audioUrl;
if (!source) throw new Error("Current global segment has no audio source.");
const audioUrl = new URL(source, `${baseUrl}/`);
const audio = await fetch(audioUrl, { headers: { Range: "bytes=0-2047" }, signal: AbortSignal.timeout(15_000) });
if (!audio.ok || !audio.headers.get("content-type")?.startsWith("audio/")) throw new Error(`Audio smoke failed (${audio.status}).`);
console.info(JSON.stringify({ ok: true, baseUrl, mode: health.mode, stationStatus: station.stationStatus, onAir: station.current.type, segmentId: station.current.segmentId }));
