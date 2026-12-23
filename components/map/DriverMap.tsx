"use client";

import { useEffect, useRef, useState } from "react";
import { createCarLayer } from "@/components/map/car-layer";
import { maplibregl } from "@/components/map/maplibre";
import { along, roadPath, type Pt } from "@/components/map/road-path";
import "maplibre-gl/dist/maplibre-gl.css";

export type MapDriver = {
  id: string;
  name: string;
  phone: string | null;
  plate: string | null;
  onTrip: boolean;
  pos: { lat: number; lng: number } | null;
  /** km/h */
  speed: number | null;
  heading: number | null;
  seconds: number | null;
  stale: boolean;
};

const STYLE = process.env.NEXT_PUBLIC_MAP_STYLE_LIGHT || "https://tiles.openfreemap.org/styles/positron";
const RIYADH: [number, number] = [46.6753, 24.7136];
/** how long a car takes to glide to its new position: about the time between two reports */
const GLIDE_MS = 4000;
/** on-screen length of a car, in pixels */
const CAR_PX = 86;

const color = (d: MapDriver) => (d.stale ? "#a8a29e" : d.onTrip ? "#0284c7" : "#059669");
const ago = (s: number | null) => (s == null ? "no location yet" : s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`);
const kmh = (d: MapDriver) => (d.stale || d.speed == null ? null : Math.round(d.speed));

/** `gps` is what the phone reported; `path` and `now` are on the road */
type Car = { d: MapDriver; gps: Pt; path: Pt[]; now: Pt; heading: number; start: number; seq: number; label: maplibregl.Marker };

export function DriverMap({ drivers }: { drivers: MapDriver[] }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const cars = useRef(new Map<string, Car>());
  const frame = useRef(0);
  const framed = useRef(false);
  const follow = useRef("");
  const draw = useRef(() => {});
  const [selected, setSelected] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({ container: el.current, style: STYLE, center: RIYADH, zoom: 10, pitch: 55, maxPitch: 70, attributionControl: false, canvasContextAttributes: { antialias: true } });
    m.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current);
    const shown = cars.current;

    const render = () => {
      const t = performance.now();
      let moving = false;
      for (const c of shown.values()) {
        if (!c.path.length) continue; // still finding the road
        const k = Math.min(1, (t - c.start) / GLIDE_MS);
        if (k < 1) moving = true;
        const at = along(c.path, k);
        c.now = at.pos;
        // point along the road, turning the short way round
        if (at.heading != null) c.heading += (((at.heading - c.heading + 540) % 360) - 180) * (k < 1 ? 0.25 : 1);
        c.label.setLngLat([c.now.lng, c.now.lat]).addTo(m);
      }
      m.triggerRepaint();
      const f = shown.get(follow.current);
      if (f && moving) m.setCenter([f.now.lng, f.now.lat]);
      cancelAnimationFrame(frame.current);
      if (moving) frame.current = requestAnimationFrame(render);
    };
    draw.current = render;

    m.on("load", () => {
      m.addLayer(
        createCarLayer(
          () => [...shown].filter(([, c]) => c.path.length).map(([id, c]) => ({ id, ...c.now, heading: c.heading, color: color(c.d) })),
          CAR_PX,
        ),
      );
      setReady(true);
    });
    const pick = (id: string) => {
      follow.current = id;
      setSelected(id);
    };
    // 3D layers have no click events of their own: take the car nearest to the tap
    m.on("click", (e) => {
      for (const [id, c] of shown) {
        const p = m.project([c.now.lng, c.now.lat]);
        if (Math.hypot(p.x - e.point.x, p.y - e.point.y) < CAR_PX / 2) return pick(id);
      }
    });
    // dragging the map means the admin wants to look elsewhere
    m.on("dragstart", () => {
      follow.current = "";
    });
    map.current = m;
    return () => {
      cancelAnimationFrame(frame.current);
      ro.disconnect();
      m.remove();
      shown.clear();
      map.current = null;
      framed.current = false;
    };
  }, []);

  // new positions on every refresh: each car glides from where it is shown now to where it reported
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const shown = cars.current;
    const here = drivers.filter((d) => d.pos);
    for (const [id, c] of shown) {
      if (!here.some((d) => d.id === id)) {
        c.label.remove();
        shown.delete(id);
      }
    }
    for (const d of here) {
      const pos = d.pos!;
      let c = shown.get(d.id);
      const isNew = !c;
      if (!c) {
        const tag = document.createElement("div");
        tag.className = "pointer-events-none rounded-full bg-stone-900/90 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-white shadow";
        const label = new maplibregl.Marker({ element: tag, anchor: "bottom", offset: [0, -46] });
        c = { d, gps: pos, path: [], now: pos, heading: d.heading ?? 0, start: 0, seq: 0, label };
        shown.set(d.id, c);
      }
      if (isNew || c.gps.lat !== pos.lat || c.gps.lng !== pos.lng) {
        const car = c;
        const from = isNew ? pos : c.gps;
        const seq = ++car.seq;
        car.gps = pos;
        roadPath(from, pos).then((path) => {
          // drop answers that arrive after a newer position, or after the car left the map
          if (car.seq !== seq || shown.get(d.id) !== car) return;
          // start from where the car is drawn now, so it never jumps back
          car.path = car.path.length ? [car.now, ...path.slice(1)] : path;
          car.start = performance.now();
          draw.current();
        });
      }
      c.d = d;
      const speed = kmh(d);
      // textContent only: names are typed by users
      c.label.getElement().textContent = `${d.name.split(" ")[0]}${speed == null ? "" : ` · ${speed} km/h`}`;
    }
    if (!framed.current && here.length) {
      const b = new maplibregl.LngLatBounds();
      for (const d of here) b.extend([d.pos!.lng, d.pos!.lat]);
      m.fitBounds(b, { padding: 80, duration: 0, maxZoom: 16, pitch: 55 });
      framed.current = true;
    }
    draw.current();
  }, [drivers, ready]);

  const focus = (d: MapDriver) => {
    if (!d.pos) return;
    follow.current = d.id;
    setSelected(d.id);
    map.current?.flyTo({ center: [d.pos.lng, d.pos.lat], zoom: 16.5, pitch: 60 });
  };

  const sel = drivers.find((d) => d.id === selected);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <div className="relative h-[70vh] overflow-hidden rounded-2xl ring-1 ring-line">
        <div ref={el} className="h-full w-full" />
        {sel && (
          <div className="absolute top-3 left-3 flex items-center gap-4 rounded-2xl bg-white/95 px-4 py-3 shadow-lg ring-1 ring-line">
            <div className="text-center">
              <div className="text-3xl leading-none font-bold tabular-nums">{kmh(sel) ?? "–"}</div>
              <div className="text-[11px] text-muted">km/h</div>
            </div>
            <div className="text-sm">
              <div className="font-semibold">{sel.name}</div>
              <div className="text-xs text-muted">{[sel.plate, sel.phone].filter(Boolean).join(" · ")}</div>
              <div className="text-xs" style={{ color: color(sel) }}>{sel.onTrip ? "On a trip" : "Free"} · {ago(sel.seconds)}</div>
            </div>
          </div>
        )}
      </div>
      <ul className="max-h-[70vh] space-y-2 overflow-y-auto">
        {drivers.length === 0 && <li className="text-sm text-muted">No active chauffeurs right now.</li>}
        {drivers.map((d) => (
          <li key={d.id}>
            <button type="button" onClick={() => focus(d)} disabled={!d.pos} className={`flex w-full items-center gap-3 rounded-xl bg-white px-3 py-2 text-left text-sm ring-1 ${selected === d.id ? "ring-brand-600" : "ring-line"} disabled:opacity-60`}>
              <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: color(d) }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{d.name}</span>
                <span className="block text-xs text-muted">{d.plate ?? "No plate"} · {d.pos ? ago(d.seconds) : "no recent location"}</span>
              </span>
              {d.pos && kmh(d) != null && <span className="shrink-0 text-xs font-semibold tabular-nums">{kmh(d)} km/h</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
