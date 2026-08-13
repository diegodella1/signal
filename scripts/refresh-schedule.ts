import "dotenv/config";
import { runJob } from "../lib/jobs/runner";

console.info(JSON.stringify(await runJob("refresh-schedule", { idempotencyKey: `cli:refresh-schedule:${Date.now()}`, dryRun: process.argv.includes("--dry-run") }), null, 2));
