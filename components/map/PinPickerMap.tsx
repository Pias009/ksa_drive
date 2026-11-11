"use client";

import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";

const STYLE = process.env.NEXT_PUBLIC_MAP_STYLE_LIGHT || "https://tiles.openfreemap.org/styles/positron";

/**
 * Plain light map for choosing a point: the caller draws a fixed pin over the centre,
 * the user drags the map under it. Reports the centre on every move. No GPS is used.
 */
export function PinPickerMap({
  center,
  onMove,
  className = "",
}: {
  center: { lat: number; lng: number };
  onMove: (p: { lat: number; lng: number; moving: boolean }) => void;
  className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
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
      report(false);
    });
    // redraw at the right size if the box changes (opening animation, rotation, keyboard)
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      m.remove();
    };
    // the map is created once; later centre changes are driven by the user dragging
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={el} className={className} />;
}
