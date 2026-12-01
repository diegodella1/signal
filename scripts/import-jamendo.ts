import "dotenv/config";
import { importTracks } from "../lib/admin/catalog";
import { JamendoProvider } from "../lib/providers/jamendo";
import { assertOperationsActive } from "../lib/station/operations";

const activate = process.argv.includes("--activate");
const featured = process.argv.includes("--featured");
const limitArg = process.argv.find((value) => value.startsWith("--limit="));
const featuredLimit = Math.min(100, Math.max(8, Number(limitArg?.split("=")[1] ?? 48)));
const values = process.argv.slice(2).filter((value) => !value.startsWith("--")).flatMap((value) => value.split(","));
const providerIds = values.map((value) => value.trim()).filter((value) => /^\d+$/.test(value));
if (!featured && !providerIds.length) throw new Error("Usage: pnpm music:import -- <jamendo-id[,id...]> [--activate] or --featured [--limit=48]");
await assertOperationsActive();
const provider = new JamendoProvider();
const tracks = featured
  ? await provider.featuredMix(featuredLimit)
  : await provider.tracksByIds(providerIds.slice(0, 100));
console.info(JSON.stringify(await importTracks(tracks, featured ? false : activate)));
