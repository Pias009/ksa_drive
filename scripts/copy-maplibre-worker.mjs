// maplibre-gl v6 loads its tile worker from a separate file next to its own module. Once bundled, that path doesn't
// exist (/_next/static/chunks/maplibre-gl-worker.mjs → 404) and the map draws no tiles. Copy the worker from the
// installed package into public/ so it is served at /maplibre/maplibre-gl-worker.js (components/map/maplibre.ts).
// Runs on postinstall, so the worker always matches the installed maplibre-gl version.
import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const pkgDir = dirname(require.resolve("maplibre-gl/package.json"));
const src = join(pkgDir, "dist", "maplibre-gl-worker.mjs");
const outDir = join(process.cwd(), "public", "maplibre");
if (!existsSync(src)) {
  console.warn(`[maplibre] worker not found at ${src}; maps may not draw tiles`);
  process.exit(0);
}
mkdirSync(outDir, { recursive: true });
copyFileSync(src, join(outDir, "maplibre-gl-worker.js"));
console.log(`[maplibre] worker copied to public/maplibre (v${require("maplibre-gl/package.json").version})`);
