import "server-only";

import { spawn } from "node:child_process";

async function pipeProcess(command: string, args: string[], input: Uint8Array) {
  return new Promise<Uint8Array>((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    const errors: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => errors.push(chunk));
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve(new Uint8Array(Buffer.concat(chunks)));
      else reject(new Error(`${command} failed (${code}): ${Buffer.concat(errors).toString("utf8").slice(-1_000)}`));
    });
    child.stdin.end(input);
  });
}

export function normalizeSpeechMp3(input: Uint8Array) {
  return pipeProcess("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-af", "loudnorm=I=-19:TP=-1:LRA=7", "-ac", "1", "-ar", "48000", "-codec:a", "libmp3lame", "-b:a", "128k", "-f", "mp3", "pipe:1"], input);
}

export function probeAudioDurationMs(input: Uint8Array) {
  return new Promise<number>((resolve, reject) => {
    const child = spawn("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", "pipe:0"], { stdio: ["pipe", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    const errors: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => errors.push(chunk));
    child.once("error", reject);
    child.once("close", (code) => {
      const seconds = Number(Buffer.concat(chunks).toString("utf8").trim());
      if (code === 0 && Number.isFinite(seconds) && seconds > 0) resolve(Math.round(seconds * 1_000));
      else reject(new Error(`ffprobe failed (${code}): ${Buffer.concat(errors).toString("utf8").slice(-1_000)}`));
    });
    child.stdin.end(input);
  });
}
