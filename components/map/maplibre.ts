"use client";

import * as maplibregl from "maplibre-gl";

// maplibre-gl v6 looks for its worker next to its own module, which doesn't exist once bundled, so point it at the
// copy in public/ (scripts/copy-maplibre-worker.mjs, run on install). ?v= busts caches when the version changes.
if (typeof window !== "undefined") {
  maplibregl.setWorkerUrl(`/maplibre/maplibre-gl-worker.js?v=${maplibregl.getVersion()}`);
}

export { maplibregl };
