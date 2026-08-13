import "dotenv/config";
import { importVisualAssets } from "../lib/admin/catalog";
import { AicProvider } from "../lib/providers/aic";
import { MetProvider } from "../lib/providers/met";
import { NasaProvider } from "../lib/providers/nasa";
import { assertOperationsActive } from "../lib/station/operations";

const args = process.argv.slice(2).filter((value) => value !== "--");
const providerName = (args[0] ?? "MET").toUpperCase();
const query = args[1] ?? "abstract art";
const limit = Math.min(100, Math.max(1, Number(args[2] ?? 25)));
await assertOperationsActive();
const providers = { MET: new MetProvider(), AIC: new AicProvider(), NASA: new NasaProvider() };
const provider = providers[providerName as keyof typeof providers];
if (!provider) throw new Error("Provider must be MET, AIC, or NASA.");
const assets = await provider.search(query, limit);
console.info(JSON.stringify({ provider: providerName, query, ...(await importVisualAssets(assets)) }));
