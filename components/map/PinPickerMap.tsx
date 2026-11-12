"use client";

import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";

const STYLE = process.env.NEXT_PUBLIC_MAP_STYLE_LIGHT || "https://tiles.openfreemap.org/styles/positron";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

/**
 * Plain light map for choosing a point: the caller draws a fixed pin over the centre,
 * the user drags the map under it. Reports the centre on every move. No GPS is used.
 * `road` (the nearest road point to the pin) draws a dotted link from the pin to that road,
 * where the chauffeur will stop when the pin is inside a building or off the road.
 */
export function PinPickerMap({
  center,
  onMove,
  road,
  className = "",
}: {
  center: { lat: number; lng: number };
  onMove: (p: { lat: number; lng: number; moving: boolean }) => void;
  road?: { from: { lat: number; lng: number }; to: { lat: number; lng: number } } | null;
  className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const onMoveRef = useRef(onMove);
  useEffect(() => {
    onMoveRef.current = onMove;
  });

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({
      container: el.current,
      style: STYLE,
      center: [center.lng, center.lat],
      zoom: 15,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.AttributionControl({ compact: true }), "top-left");
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const report = (moving: boolean) => {
      const c = m.getCenter();
      onMoveRef.current({ lat: c.lat, lng: c.lng, moving });
    };
    m.on("movestart", () => report(true));
    m.on("moveend", () => report(false));
    m.on("load", () => {
      m.resize();
      // dotted pin → road link and a small dot where the road is
      m.addSource("to-road", { type: "geojson", data: EMPTY });
      m.addLayer({ id: "to-road", type: "line", source: "to-road", filter: ["==", "$type", "LineString"], layout: { "line-cap": "round" }, paint: { "line-color": "#0b6466", "line-width": 3.5, "line-dasharray": [0.1, 2] } });
      m.addLayer({ id: "road-dot", type: "circle", source: "to-road", filter: ["==", "$type", "Point"], paint: { "circle-radius": 6, "circle-color": "#12807F", "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5 } });
      map.current = m;
      setReady(true);
      report(false);
    });
    // redraw at the right size if the box changes (opening animation, rotation, keyboard)
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      map.current = null;
      m.remove();
    };
    // the map is created once; later centre changes are driven by the user dragging
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const src = map.current?.getSource("to-road") as maplibregl.GeoJSONSource | undefined;
    if (!ready || !src) return;
    if (!road) {
      src.setData(EMPTY);
      return;
    }
    const from: [number, number] = [road.from.lng, road.from.lat];
    const to: [number, number] = [road.to.lng, road.to.lat];
    src.setData({
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [from, to] } },
        { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: to } },
      ],
    });
  }, [road, ready]);

  return <div ref={el} className={className} />;
}
