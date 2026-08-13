import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { hashPassword } from "../lib/auth/crypto";

const argument = process.argv[2];
const reader = argument ? null : createInterface({ input: stdin, output: stdout });
const password = argument ?? (await reader!.question("Admin password (12+ characters): "));
reader?.close();
if (password.length < 12) throw new Error("Password must contain at least 12 characters.");
console.info(await hashPassword(password));
