"use client";

import { useEffect, useRef, useState } from "react";
import { createCarLayer } from "@/components/map/car-layer";
import { maplibregl } from "@/components/map/maplibre";
import { ahead, Roads, snap, type Pt } from "@/components/map/road-snap";
import { createSpeedometer } from "@/components/map/speedometer";
import "maplibre-gl/dist/maplibre-gl.css";

export type MapDriver = {
  id: string;
  name: string;
  phone: string | null;
  plate: string | null;
  onTrip: boolean;
  pos: Pt | null;
  /** km/h */
  speed: number | null;
  heading: number | null;
  /** when the position was received (server time, ms): tells a new report from a repeated one */
  at: number | null;
  /** age of the position */
  seconds: number | null;
  stale: boolean;
};

const STYLE = process.env.NEXT_PUBLIC_MAP_STYLE_LIGHT || "https://tiles.openfreemap.org/styles/positron";
const RIYADH: [number, number] = [46.6753, 24.7136];
const POLL_MS = 1000;
/** on-screen length of a car, in pixels */
const CAR_PX = 86;
/** a car is moved forward to where it should be by now, for reports up to this old (seconds) */
const MAX_PREDICT_S = 3;
/** km/h above which the reported direction can be trusted */
const DRIVING = 6;
/** further than this between two reports: jump, don't glide across the city */
const JUMP_M = 600;

const color = (d: MapDriver) => (d.stale ? "#a8a29e" : d.onTrip ? "#0284c7" : "#059669");
const ago = (s: number | null) => (s == null ? "no location yet" : s < 3 ? "live" : s < 60 ? `${Math.round(s)}s ago` : `${Math.round(s / 60)} min ago`);
const kmh = (d: MapDriver) => (d.stale || d.speed == null ? null : Math.round(d.speed));
const turn = (from: number, to: number) => ((to - from + 540) % 360) - 180;

type Car = {
  d: MapDriver;
  /** the glide between two reports, before it is put on the road */
  from: Pt;
  to: Pt;
  start: number;
  ms: number;
  /** how far the road is from the glide; eased, so changing roads never looks like a jump */
  off: Pt;
  now: Pt;
  heading: number;
  roads: ReturnType<Roads["near"]>;
  dial: ReturnType<typeof createSpeedometer>;
  label: maplibregl.Marker;
};

export function DriverMap({ initial }: { initial: MapDriver[] }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const roads = useRef<Roads | null>(null);
  const cars = useRef(new Map<string, Car>());
  const framed = useRef(false);
  const follow = useRef("");
  const draw = useRef(() => {});
  const [drivers, setDrivers] = useState(initial);
  const [offline, setOffline] = useState(false);
  const [selected, setSelected] = useState("");
  const [ready, setReady] = useState(false);

  // latest positions, one request at a time so a slow connection never queues up old answers
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let misses = 0;
    const poll = async () => {
      const began = Date.now();
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch("/api/admin/live-drivers", { cache: "no-store", signal: AbortSignal.timeout(8000) });
          if (!res.ok) throw new Error(String(res.status));
          const data = (await res.json()) as { drivers: MapDriver[] };
          if (stopped) return;
          setDrivers(data.drivers);
          misses = 0;
        } catch {
          misses++;
        }
        if (stopped) return;
        setOffline(misses >= 3);
      }
      timer = setTimeout(poll, Math.max(200, POLL_MS - (Date.now() - began)));
    };
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({ container: el.current, style: STYLE, center: RIYADH, zoom: 10, pitch: 55, maxPitch: 70, attributionControl: false, canvasContextAttributes: { antialias: true } });
    m.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current);
    const shown = cars.current;
    let frame = 0;
    let last = 0;

    const render = () => {
      const t = performance.now();
      const ease = 1 - Math.exp(-Math.min(100, t - last) / 180); // same smoothness at any frame rate
      last = t;
      let moving = false;
      for (const c of shown.values()) {
        const k = Math.min(1, (t - c.start) / c.ms);
        const p = { lat: c.from.lat + (c.to.lat - c.from.lat) * k, lng: c.from.lng + (c.to.lng - c.from.lng) * k };
        const driving = (c.d.speed ?? 0) > DRIVING;
        const road = snap(p, driving ? (c.d.heading ?? c.heading) : null, c.roads);
        const want = road ? { lat: road.pos.lat - p.lat, lng: road.pos.lng - p.lng } : { lat: 0, lng: 0 };
        c.off = { lat: c.off.lat + (want.lat - c.off.lat) * ease, lng: c.off.lng + (want.lng - c.off.lng) * ease };
        c.now = { lat: p.lat + c.off.lat, lng: p.lng + c.off.lng };
        // a parked car stays on whichever of the road's two directions it already faces
        let to = road?.heading ?? c.d.heading ?? c.heading;
        if (road && !driving && Math.abs(turn(c.heading, to)) > 90) to = (to + 180) % 360;
        const left = turn(c.heading, to);
        c.heading = (c.heading + left * ease + 360) % 360;
        if (k < 1 || Math.abs(left) > 0.5 || Math.abs(want.lat - c.off.lat) + Math.abs(want.lng - c.off.lng) > 1e-6) moving = true;
        c.label.setLngLat([c.now.lng, c.now.lat]);
      }
      m.triggerRepaint();
      const f = shown.get(follow.current);
      if (f && moving && !m.isMoving()) m.setCenter([f.now.lng, f.now.lat]);
      cancelAnimationFrame(frame);
      frame = moving ? requestAnimationFrame(render) : 0;
    };
    draw.current = () => {
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(render);
      }
    };

    m.on("load", () => {
      roads.current = new Roads(m);
      m.addLayer(createCarLayer(() => [...shown].map(([id, c]) => ({ id, ...c.now, heading: c.heading, color: color(c.d) })), CAR_PX));
      setReady(true);
    });
    // more roads are loaded after zooming in or moving: look again which one each car is on
    m.on("idle", () => {
      for (const c of shown.values()) c.roads = roads.current?.near(c.to) ?? [];
      const settled = [...shown.values()].every((c) => {
        const s = snap(c.to, (c.d.speed ?? 0) > DRIVING ? c.d.heading : null, c.roads);
        return !s || Math.abs(s.pos.lat - c.now.lat) + Math.abs(s.pos.lng - c.now.lng) < 1e-5;
      });
      if (!settled) draw.current();
    });
    // 3D layers have no click events of their own: take the car nearest to the tap
    m.on("click", (e) => {
      for (const [id, c] of shown) {
        const p = m.project([c.now.lng, c.now.lat]);
        if (Math.hypot(p.x - e.point.x, p.y - e.point.y) < CAR_PX / 2) {
          follow.current = id;
          setSelected(id);
          return;
        }
      }
    });
    // dragging the map means the admin wants to look elsewhere
    m.on("dragstart", () => {
      follow.current = "";
    });
    map.current = m;
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      m.remove();
      shown.clear();
      map.current = null;
      roads.current = null;
      framed.current = false;
      setReady(false);
    };
  }, []);

  // a new report: glide from where the car is drawn to where it should be by now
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
    const t = performance.now();
    for (const d of here) {
      const c = shown.get(d.id);
      const speed = kmh(d);
      const age = Math.min(d.seconds ?? 0, MAX_PREDICT_S);
      const target = speed != null && speed > DRIVING && d.heading != null ? ahead(d.pos!, d.heading, (speed / 3.6) * age) : d.pos!;
      if (!c) {
        const dial = createSpeedometer();
        const label = new maplibregl.Marker({ element: dial.el, anchor: "bottom", offset: [0, -54] }).setLngLat([target.lng, target.lat]).addTo(m);
        const near = roads.current?.near(target) ?? [];
        const road = snap(target, speed != null && speed > DRIVING ? d.heading : null, near);
        const off = road ? { lat: road.pos.lat - target.lat, lng: road.pos.lng - target.lng } : { lat: 0, lng: 0 };
        dial.set(d.name.split(" ")[0], speed);
        shown.set(d.id, { d, from: target, to: target, start: t, ms: 1, off, now: road?.pos ?? target, heading: road?.heading ?? d.heading ?? 0, roads: near, dial, label });
        continue;
      }
      if (d.at !== c.d.at) {
        const k = Math.min(1, (t - c.start) / c.ms);
        const at = { lat: c.from.lat + (c.to.lat - c.from.lat) * k, lng: c.from.lng + (c.to.lng - c.from.lng) * k };
        const far = new maplibregl.LngLat(at.lng, at.lat).distanceTo(new maplibregl.LngLat(target.lng, target.lat)) > JUMP_M;
        // take as long as the gap between the last two reports, so the car neither stops and starts nor falls behind
        const gap = (d.at ?? 0) - (c.d.at ?? 0);
        Object.assign(c, { from: far ? target : at, to: target, start: t, ms: Math.max(700, Math.min(2000, gap * 1.1)), roads: roads.current?.near(target) ?? [] });
      }
      c.d = d;
      c.dial.set(d.name.split(" ")[0], speed);
    }
    if (!framed.current && here.length) {
      const b = new maplibregl.LngLatBounds();
      for (const d of here) b.extend([d.pos!.lng, d.pos!.lat]);
      m.fitBounds(b, { padding: 110, duration: 0, maxZoom: 16.5, pitch: 55 });
      framed.current = true;
    }
    draw.current();
  }, [drivers, ready]);

  const focus = (d: MapDriver) => {
    if (!d.pos) return;
    follow.current = d.id;
    setSelected(d.id);
    const at = cars.current.get(d.id)?.now ?? d.pos;
    map.current?.flyTo({ center: [at.lng, at.lat], zoom: 17, pitch: 60, duration: 1200 });
  };

  const sel = drivers.find((d) => d.id === selected);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <div className="relative h-[70vh] overflow-hidden rounded-2xl ring-1 ring-line">
        <div ref={el} className="h-full w-full" />
        {offline && <p role="status" className="absolute inset-x-0 bottom-10 mx-auto w-fit rounded-full bg-rose-600 px-3 py-1 text-xs font-semibold text-white">Connection lost. Positions may be old, trying again…</p>}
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
