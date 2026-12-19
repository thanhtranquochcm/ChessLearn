import { cp, mkdir, rm } from "node:fs/promises";

const standalone = new URL("../.next/standalone/", import.meta.url);
await mkdir(new URL(".next/", standalone), { recursive: true });
await cp(new URL("../.next/static/", import.meta.url), new URL(".next/static/", standalone), { recursive: true });
await cp(new URL("../public/", import.meta.url), new URL("public/", standalone), { recursive: true });
// electron-builder applies the repo's node_modules ignore rule to extraResources.
// Stage Next's traced runtime modules under a distinct directory name instead.
const runtimeModules = new URL("runtime-modules/", standalone);
await rm(runtimeModules, { recursive: true, force: true });
await cp(new URL("node_modules/", standalone), runtimeModules, { recursive: true });
// Next's file tracer may copy build-time environment files. Never ship them.
for (const name of [".env", ".env.local", ".env.production", ".env.production.local"]) {
  await rm(new URL(name, standalone), { force: true });
}
console.log("Desktop server, Stockfish and license assets prepared.");
