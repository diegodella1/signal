const baseUrl = process.env.CRON_BASE_URL ?? "http://app:3000";
const secret = process.env.CRON_SECRET;
if (!secret || secret.length < 24) throw new Error("CRON_SECRET is not configured.");

const jobs = [
  ["refresh-schedule", 15 * 60_000],
  ["ingest-news", 10 * 60_000],
  ["build-news", 15 * 60_000],
  ["generate-tts", 10 * 60_000],
  ["ingest-visuals", 24 * 60 * 60_000],
  ["cleanup", 24 * 60 * 60_000],
];
const running = new Set();

async function run(name) {
  if (running.has(name)) return;
  running.add(name);
  const startedAt = new Date().toISOString();
  try {
    const response = await fetch(`${baseUrl}/api/internal/cron/${name}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(190_000),
    });
    const result = await response.json();
    console.info(JSON.stringify({ level: response.ok ? "info" : "error", process: "cron", name, startedAt, status: response.status, result }));
  } catch (error) {
    console.error(JSON.stringify({ level: "error", process: "cron", name, startedAt, error: String(error) }));
  } finally {
    running.delete(name);
  }
}

for (const [name, cadence] of jobs) {
  setTimeout(() => void run(name), name === "refresh-schedule" ? 2_000 : 20_000 + Math.random() * 20_000);
  setInterval(() => void run(name), cadence);
}
console.info(JSON.stringify({ level: "info", process: "cron", jobs: jobs.map(([name]) => name) }));
