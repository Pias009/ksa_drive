"use client";

import { maplibregl } from "@/components/map/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";

const STYLE = process.env.NEXT_PUBLIC_MAP_STYLE_LIGHT || "https://tiles.openfreemap.org/styles/positron";

export type MapZone = { id: string; name: string; lat: number; lng: number; radiusKm: number; enabled: boolean };

/** Circle as a 64-point polygon (good enough for city-sized zones). */
function circle(z: { lat: number; lng: number; radiusKm: number }) {
  const pts: [number, number][] = [];
  const dLat = z.radiusKm / 110.574;
  const dLng = z.radiusKm / (111.32 * Math.cos((z.lat * Math.PI) / 180));
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    pts.push([z.lng + dLng * Math.cos(a), z.lat + dLat * Math.sin(a)]);
  }
  return pts;
}

function geojson(zones: MapZone[], draft: MapZone | null): GeoJSON.FeatureCollection {
  const all = draft ? [...zones, draft] : zones;
  return {
    type: "FeatureCollection",
    features: all.map((z) => ({
      type: "Feature",
      properties: { name: z.name, state: z.id === "draft" ? "draft" : z.enabled ? "on" : "off" },
      geometry: { type: "Polygon", coordinates: [circle(z)] },
    })),
  };
}

/**
 * Admin map of a city's service zones: green = active, grey = off, dashed blue = the zone being added.
 * Clicking the map reports the point (used as the new zone's centre).
 */
export function ZoneMap({
  center,
  zones,
  draft,
  onPick,
  className = "",
}: {
  center: { lat: number; lng: number };
  zones: MapZone[];
  draft: MapZone | null;
  onPick?: (p: { lat: number; lng: number }) => void;
  className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const ready = useRef(false);
  const pickRef = useRef(onPick);
  const data = useRef({ zones, draft });
  useEffect(() => {
    pickRef.current = onPick;
    data.current = { zones, draft };
  });

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({ container: el.current, style: STYLE, center: [center.lng, center.lat], zoom: 9, attributionControl: false, dragRotate: false });
    m.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.on("load", () => {
      m.addSource("zones", { type: "geojson", data: geojson(data.current.zones, data.current.draft) });
      m.addLayer({
        id: "zones-fill",
        type: "fill",
        source: "zones",
        paint: { "fill-color": ["match", ["get", "state"], "on", "#10b981", "draft", "#3b82f6", "#a8a29e"], "fill-opacity": 0.15 },
      });
      m.addLayer({
        id: "zones-line",
        type: "line",
        source: "zones",
        paint: {
          "line-color": ["match", ["get", "state"], "on", "#059669", "draft", "#2563eb", "#78716c"],
          "line-width": 2,
          "line-dasharray": ["match", ["get", "state"], "draft", ["literal", [2, 2]], ["literal", [1, 0]]],
        },
      });
      ready.current = true;
      m.resize();
    });
    m.on("click", (e) => pickRef.current?.({ lat: Math.round(e.lngLat.lat * 1e5) / 1e5, lng: Math.round(e.lngLat.lng * 1e5) / 1e5 }));
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current);
    map.current = m;
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
      ready.current = false;
    };
    // the map is created once per city (the parent remounts it with a key)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // redraw circles when zones or the draft change
  useEffect(() => {
    const m = map.current;
    if (!m || !ready.current) return;
    (m.getSource("zones") as maplibregl.GeoJSONSource | undefined)?.setData(geojson(zones, draft));
  }, [zones, draft]);

  // frame every zone once they're known
  useEffect(() => {
    const m = map.current;
    if (!m || !zones.length) return;
    const fit = () => {
      const b = new maplibregl.LngLatBounds();
      for (const z of zones) for (const p of circle(z)) b.extend(p);
      m.fitBounds(b, { padding: 30, duration: 0, maxZoom: 12 });
    };
    if (m.loaded()) fit();
    else m.once("load", fit);
    // only when the set of zones changes, not on every draft move
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zones.map((z) => `${z.id}:${z.radiusKm}:${z.lat}:${z.lng}`).join("|")]);

  return <div ref={el} className={className} />;
}
