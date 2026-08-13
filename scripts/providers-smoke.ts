import "dotenv/config";
import { getEnv } from "../lib/env";
import { AicProvider } from "../lib/providers/aic";
import { JamendoProvider } from "../lib/providers/jamendo";
import { MetProvider } from "../lib/providers/met";
import { NasaProvider } from "../lib/providers/nasa";

const results: Record<string, unknown> = {};
for (const provider of [new MetProvider(), new AicProvider(), new NasaProvider()]) {
  try { results[provider.name] = { ok: true, records: (await provider.search("geometry", 1)).length }; }
  catch (error) { results[provider.name] = { ok: false, error: String(error) }; }
}
if (getEnv().JAMENDO_CLIENT_ID) {
  try {
    const records = (await new JamendoProvider().featuredMix(8)).length;
    results.JAMENDO = records > 0 ? { ok: true, records } : { ok: false, error: "No featured tracks passed validation." };
  }
  catch (error) { results.JAMENDO = { ok: false, error: String(error) }; }
} else results.JAMENDO = { ok: false, skipped: "not configured" };
console.info(JSON.stringify(results, null, 2));
if (Object.values(results).some((value) => (value as { ok: boolean }).ok === false && !(value as { skipped?: string }).skipped)) process.exitCode = 1;
