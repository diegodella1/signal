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
if (!station.currentTrack?.id || !station.nextTrack?.id || !station.visuals?.length) throw new Error("Station manifest is incomplete.");
const session = await json("/api/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
const decision = await json(`/api/sessions/${session.sessionId}/boundary`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ boundaryEventId: crypto.randomUUID(), kind: "track_ended", finishedObjectId: station.currentTrack.id, finishedAt: new Date().toISOString(), queueRevision: session.queueRevision ?? 0, finishedDurationSec: station.currentTrack.durationSec }) });
if (!decision.type) throw new Error("Boundary decision is incomplete.");
const attribution = await json(`/api/attributions?trackId=${station.currentTrack.id}&visualId=${station.visuals[0].id}`);
if (!attribution.track?.creditLine || !attribution.visual?.creditLine) throw new Error("Attribution is incomplete.");
const audioUrl = new URL(station.currentTrack.streamUrl, `${baseUrl}/`);
const audio = await fetch(audioUrl, { headers: { Range: "bytes=0-2047" }, signal: AbortSignal.timeout(15_000) });
if (!audio.ok || !audio.headers.get("content-type")?.startsWith("audio/")) throw new Error(`Audio smoke failed (${audio.status}).`);
console.info(JSON.stringify({ ok: true, baseUrl, mode: health.mode, stationStatus: station.stationStatus, decision: decision.type }));
