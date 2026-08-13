import "dotenv/config";
import { transitionEditorial } from "../lib/admin/catalog";

const id = process.argv[2];
if (!id) throw new Error("Usage: pnpm editorial:approve -- <editorial-uuid>");
console.info(JSON.stringify(await transitionEditorial(id, "approve")));
