"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createCarLayer } from "@/components/map/car-layer";
import { maplibregl } from "@/components/map/maplibre";
import { ahead, Roads, snap, type Pt } from "@/components/map/road-snap";
import { createSpeedometer } from "@/components/map/speedometer";
import { Signal } from "@/components/Signal";
import { bearing as bearingTo } from "@/lib/geo";
import { PingMeter } from "@/lib/signal";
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
  /** the phone's network round trip, null when unknown or lost */
  netMs: number | null;
  /** should have reported by now but hasn't */
  silent: boolean;
  /** when the position was received (server time, ms): tells a new report from a repeated one */
  at: number | null;
  /** age of the position */
  seconds: number | null;
  stale: boolean;
  /** the booking this chauffeur is driving, or the next one */
  trip: { rideId: string; passenger: string; to: "pickup" | "drop" | null; km: number | null; minutes: number | null; approx: boolean } | null;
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
/** how gently the car is corrected towards its reported position (seconds): GPS errors must not show as speeding up and braking */
const CORRECT_S = 3;
/** being ahead by less than this is just GPS error */
const OVERSHOOT_M = 7;
/** further off than GPS error explains: catch up quickly */
const CATCH_UP_M = 30;
/** a standing car isn't moved for GPS drift smaller than this */
const DRIFT_M = 12;
/** further than this between two reports: jump, don't glide across the city */
const JUMP_M = 600;

/** Cameras that follow the chosen car. `lower` moves the car down the screen (share of the height), to see the road ahead. */
const VIEWS = {
  drone: { label: "Drone", hint: "Flies behind the car and turns with it", zoom: 17.6, pitch: 68, lower: 0.3 },
  top: { label: "Top", hint: "Straight down, north up", zoom: 17, pitch: 0, lower: 0 },
  orbit: { label: "Orbit", hint: "Circles around the car", zoom: 17.8, pitch: 62, lower: 0.1 },
} as const;
type View = keyof typeof VIEWS;
const FLY_MS = 1400;
const ORBIT_DEG_S = 9;

const color = (d: MapDriver) => (d.stale ? "#a8a29e" : d.onTrip ? "#0284c7" : "#059669");
const ago = (s: number | null) => (s == null ? "no location yet" : s < 3 ? "live" : s < 60 ? `${Math.round(s)}s ago` : `${Math.round(s / 60)} min ago`);
const kmh = (d: MapDriver) => (d.stale || d.speed == null ? null : Math.round(d.speed));
const metres = (a: Pt, b: Pt) => new maplibregl.LngLat(a.lng, a.lat).distanceTo(new maplibregl.LngLat(b.lng, b.lat));
const tripLine = (t: NonNullable<MapDriver["trip"]>) =>
  t.to && t.km != null ? `${t.approx ? "~" : ""}${t.km} km · ${t.minutes} min to ${t.to === "pickup" ? "pickup" : "drop-off"}` : "At the pickup or on an hourly trip";
const turn = (from: number, to: number) => ((to - from + 540) % 360) - 180;

type Car = {
  d: MapDriver;
  /** last reported position, how old it was (seconds) and when it reached this page */
  gps: Pt;
  age: number;
  start: number;
  /** where the car is, moving at its steady speed, before it is put on the road */
  p: Pt;
  /** speed on the dial, easing towards the reported one */
  dialSpeed: number;
  /** how far the road is from p; eased, so changing roads never looks like a jump */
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
  const view = useRef<View>("drone");
  /** shown in the buttons; null = the admin moved the map away */
  const [camera, setCamera] = useState<View | null>(null);
  const draw = useRef(() => {});
  /** sends the camera to a car and keeps it there */
  const fly = useRef<(id: string, to?: View) => void>(() => {});
  const [drivers, setDrivers] = useState(initial);
  const [offline, setOffline] = useState(false);
  const [ping, setPing] = useState<number | null>(null);
  const [selected, setSelected] = useState("");
  const [ready, setReady] = useState(false);

  // latest positions, one request at a time so a slow connection never queues up old answers
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let misses = 0;
    const meter = new PingMeter();
    const poll = async () => {
      const began = Date.now();
      if (document.visibilityState === "visible") {
        try {
          const sent = performance.now();
          const res = await fetch("/api/admin/live-drivers", { cache: "no-store", signal: AbortSignal.timeout(8000) });
          if (!res.ok) throw new Error(String(res.status));
          const total = performance.now() - sent;
          const data = (await res.json()) as { drivers: MapDriver[]; took?: number };
          if (stopped) return;
          const mine = meter.add(total, data.took);
          setPing(mine);
          // the report also spent time travelling: from the phone to the server, and from there to this page
          setDrivers(data.drivers.map((d) => ({ ...d, seconds: d.seconds == null ? null : d.seconds + ((d.netMs ?? 0) + mine) / 2000 })));
          misses = 0;
        } catch {
          misses++;
        }
        if (stopped) return;
        setOffline(misses >= 3);
        if (misses >= 3) setPing(null);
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
    const m = new maplibregl.Map({ container: el.current, style: STYLE, center: RIYADH, zoom: 10, pitch: 55, maxPitch: 75, attributionControl: false, canvasContextAttributes: { antialias: true } });
    m.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current);
    const shown = cars.current;
    let frame = 0;
    let last = 0;
    let roadsAt = 0;
    /** how far the camera still is from the car it follows; null while flying there or while the admin zooms */
    let camOff: Pt | null = null;
    let flyUntil = 0;

    const render = () => {
      const t = performance.now();
      const dt = (t - last) / 1000; // real time, so slow computers keep up too
      const resumed = dt > 2; // the tab was hidden
      const ease = 1 - Math.exp(-dt / 0.18); // same smoothness at any frame rate
      last = t;
      let moving = false;
      // the roads around a car only load once the camera gets there
      const look = t - roadsAt > 500;
      if (look) roadsAt = t;
      for (const c of shown.values()) {
        const speed = c.d.stale ? 0 : (c.d.speed ?? 0);
        const driving = speed > DRIVING;
        const lead = c.age + (t - c.start) / 1000;
        const rolling = driving && lead < MAX_PREDICT_S;
        const goal = driving && c.d.heading != null ? ahead(c.gps, c.d.heading, (speed / 3.6) * Math.min(lead, MAX_PREDICT_S)) : c.gps;
        // drive on at the steady speed along the road, corrected gently towards where the phone says it is
        const error = metres(c.p, goal);
        if (resumed) c.p = goal;
        else if (rolling) {
          // drawn ahead of the phone (it is braking): slow down instead of rolling back later
          const early = error > OVERSHOOT_M && Math.abs(turn(c.heading, bearingTo(c.p, goal))) > 90 ? error - OVERSHOOT_M : 0;
          c.p = ahead(c.p, c.heading, (speed / 3.6) * dt * Math.max(0.1, 1 - early / 12));
        }
        const pull = 1 - Math.exp(-dt / (rolling && error < CATCH_UP_M ? CORRECT_S : 0.8));
        const hold = !driving && error < DRIFT_M;
        if (!hold) c.p = { lat: c.p.lat + (goal.lat - c.p.lat) * pull, lng: c.p.lng + (goal.lng - c.p.lng) * pull };
        const p = c.p;
        if (look && roads.current) c.roads = roads.current.near(p);
        const reads = kmh(c.d) == null ? null : c.d.speed!;
        c.dialSpeed += ((reads ?? 0) - c.dialSpeed) * ease * 0.7;
        if (Math.abs((reads ?? 0) - c.dialSpeed) < 0.3) c.dialSpeed = reads ?? 0;
        c.dial.speed(reads == null ? null : c.dialSpeed);
        const road = snap(p, driving ? (c.d.heading ?? c.heading) : null, c.roads);
        const want = road ? { lat: road.pos.lat - p.lat, lng: road.pos.lng - p.lng } : { lat: 0, lng: 0 };
        c.off = { lat: c.off.lat + (want.lat - c.off.lat) * ease, lng: c.off.lng + (want.lng - c.off.lng) * ease };
        c.now = { lat: p.lat + c.off.lat, lng: p.lng + c.off.lng };
        // a parked car stays on whichever of the road's two directions it already faces
        let to = road?.heading ?? c.d.heading ?? c.heading;
        if (road && !driving && Math.abs(turn(c.heading, to)) > 90) to = (to + 180) % 360;
        const left = turn(c.heading, to);
        c.heading = (c.heading + left * ease + 360) % 360;
        if (rolling || (!hold && metres(p, goal) > 0.3) || c.dialSpeed !== (reads ?? 0) || Math.abs(left) > 0.5 || Math.abs(want.lat - c.off.lat) + Math.abs(want.lng - c.off.lng) > 1e-6) moving = true;
        c.label.setLngLat([c.now.lng, c.now.lat]);
      }
      m.triggerRepaint();
      const f = shown.get(follow.current);
      if (f) {
        // not m.isMoving(): after a drag that stays true until the mouse moves again
        if (t < flyUntil || m.isZooming() || m.isRotating()) {
          camOff = null;
          moving = true;
        } else {
          const at = m.getCenter();
          const off = camOff ?? { lat: at.lat - f.now.lat, lng: at.lng - f.now.lng };
          const left = resumed ? 0 : Math.exp(-dt / 0.35);
          camOff = { lat: off.lat * left, lng: off.lng * left };
          const bearing = m.getBearing();
          const next =
            view.current === "orbit" ? bearing + ORBIT_DEG_S * Math.min(dt, 0.05) : bearing + turn(bearing, view.current === "drone" ? f.heading : 0) * (1 - Math.exp(-dt / 0.9));
          const settled = view.current !== "orbit" && Math.abs(turn(bearing, next)) < 0.01 && Math.abs(camOff.lat) + Math.abs(camOff.lng) < 1e-7;
          if (moving || !settled) {
            m.jumpTo({ center: [f.now.lng + camOff.lng, f.now.lat + camOff.lat], bearing: next });
            moving = true;
          }
        }
      }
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
      for (const c of shown.values()) c.roads = roads.current?.near(c.p) ?? [];
      const settled = [...shown.values()].every((c) => {
        const s = snap(c.p, (c.d.speed ?? 0) > DRIVING ? c.d.heading : null, c.roads);
        return !s || Math.abs(s.pos.lat - c.now.lat) + Math.abs(s.pos.lng - c.now.lng) < 1e-5;
      });
      if (!settled) draw.current();
    });
    // 3D layers have no click events of their own: find the car, or its dial above it, under the pointer
    const carAt = (x: number, y: number) => {
      let best = "";
      let bestPx = Infinity;
      for (const [id, c] of shown) {
        const p = m.project([c.now.lng, c.now.lat]);
        const px = Math.hypot(p.x - x, p.y - y);
        const onDial = Math.abs(p.x - x) < 45 && y < p.y && y > p.y - 145;
        if ((px < CAR_PX * 0.65 || onDial) && px < bestPx) {
          best = id;
          bestPx = px;
        }
      }
      return best;
    };
    m.on("click", (e) => {
      const id = carAt(e.point.x, e.point.y);
      if (id) fly.current(id);
    });
    m.on("mousemove", (e) => {
      m.getCanvas().style.cursor = carAt(e.point.x, e.point.y) ? "pointer" : "";
    });
    // dragging the map means the admin wants to look elsewhere
    m.on("dragstart", () => {
      follow.current = "";
      m.scrollZoom.enable();
      setCamera(null);
    });
    fly.current = (id, to = view.current) => {
      const c = shown.get(id);
      if (!c) return;
      follow.current = id;
      view.current = to;
      setSelected(id);
      setCamera(to);
      const v = VIEWS[to];
      // aim for where the car will be on arrival
      const speed = c.d.stale ? 0 : (c.d.speed ?? 0);
      const goal = speed > DRIVING ? ahead(c.now, c.heading, (speed / 3.6) * (FLY_MS / 1000)) : c.now;
      m.scrollZoom.enable({ around: "center" }); // zooming keeps the car in place
      flyUntil = performance.now() + FLY_MS;
      m.flyTo({
        center: [goal.lng, goal.lat],
        zoom: v.zoom,
        pitch: v.pitch,
        bearing: to === "top" ? 0 : c.heading,
        padding: { top: m.getContainer().clientHeight * v.lower, bottom: 0, left: 0, right: 0 },
        duration: FLY_MS,
      });
      draw.current();
    };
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
      const driving = speed != null && speed > DRIVING;
      const age = d.seconds ?? 0;
      const target = driving && d.heading != null ? ahead(d.pos!, d.heading, (speed / 3.6) * Math.min(age, MAX_PREDICT_S)) : d.pos!;
      if (!c) {
        const dial = createSpeedometer();
        const label = new maplibregl.Marker({ element: dial.el, anchor: "bottom", offset: [0, -54] }).setLngLat([target.lng, target.lat]).addTo(m);
        const near = roads.current?.near(target) ?? [];
        const road = snap(target, driving ? d.heading : null, near);
        const off = road ? { lat: road.pos.lat - target.lat, lng: road.pos.lng - target.lng } : { lat: 0, lng: 0 };
        dial.info(d.name.split(" ")[0], d.netMs, d.silent);
        shown.set(d.id, { d, gps: d.pos!, age, start: t, p: target, dialSpeed: speed ?? 0, off, now: road?.pos ?? target, heading: road?.heading ?? d.heading ?? 0, roads: near, dial, label });
        continue;
      }
      if (d.at !== c.d.at) {
        const parked = (d.speed ?? 0) < 1 && (c.d.speed ?? 0) < 1 && metres(c.gps, d.pos!) < DRIFT_M;
        if (!parked) c.gps = d.pos!;
        if (metres(c.p, target) > JUMP_M) c.p = target;
        c.age = age;
        c.start = t;
        c.roads = roads.current?.near(target) ?? [];
      }
      c.d = d;
      c.dial.info(d.name.split(" ")[0], d.netMs, d.silent);
    }
    if (!framed.current && here.length) {
      const b = new maplibregl.LngLatBounds();
      for (const d of here) b.extend([d.pos!.lng, d.pos!.lat]);
      m.fitBounds(b, { padding: 110, duration: 0, maxZoom: 16.5, pitch: 55 });
      framed.current = true;
    }
    draw.current();
  }, [drivers, ready]);

  const stop = () => {
    follow.current = "";
    map.current?.scrollZoom.enable();
    setCamera(null);
    setSelected("");
  };

  const sel = drivers.find((d) => d.id === selected);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <div className="relative h-[70vh] overflow-hidden rounded-2xl ring-1 ring-line">
        <div ref={el} className="h-full w-full" />
        <div className="absolute right-3 bottom-3 rounded-full bg-white/95 px-3 py-1.5 text-xs font-medium shadow ring-1 ring-line">
          You · <Signal ms={ping} />
        </div>
        {offline && <p role="status" className="absolute inset-x-0 bottom-10 mx-auto w-fit rounded-full bg-rose-600 px-3 py-1 text-xs font-semibold text-white">Connection lost. Positions may be old, trying again…</p>}
        {sel && (
          <div className="absolute top-3 left-3 space-y-3 rounded-2xl bg-white/95 px-4 py-3 shadow-lg ring-1 ring-line">
          <div className="flex items-center gap-4">
            <div className="text-center">
              <div className="text-3xl leading-none font-bold tabular-nums">{kmh(sel) ?? "–"}</div>
              <div className="text-[11px] text-muted">km/h</div>
            </div>
            <div className="text-sm">
              <div className="font-semibold">{sel.name}</div>
              <div className="text-xs text-muted">{[sel.plate, sel.phone].filter(Boolean).join(" · ")}</div>
              <div className="text-xs" style={{ color: color(sel) }}>{sel.onTrip ? "On a trip" : "Free"} · {ago(sel.seconds)}</div>
              {(sel.netMs != null || sel.silent) && <Signal ms={sel.netMs} className="text-xs text-muted" />}
            </div>
          </div>
            <div className="flex items-center gap-1" role="group" aria-label="Camera">
              {(Object.keys(VIEWS) as View[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  title={VIEWS[v].hint}
                  aria-pressed={camera === v}
                  disabled={!sel.pos}
                  onClick={() => fly.current(sel.id, v)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ring-1 disabled:opacity-50 ${camera === v ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line hover:bg-cream"}`}
                >
                  {VIEWS[v].label}
                </button>
              ))}
              <button type="button" onClick={stop} className="ml-1 rounded-lg px-2 py-1.5 text-xs font-medium text-muted hover:bg-cream">
                Close
              </button>
            </div>
            <p className="text-[11px] text-muted">{camera ? "Following. Drag the map to look around." : "Not following. Choose a camera to follow again."}</p>
          </div>
        )}
      </div>
      <ul className="max-h-[70vh] space-y-2 overflow-y-auto">
        {drivers.length === 0 && <li className="text-sm text-muted">No active chauffeurs right now.</li>}
        {drivers.map((d) => (
          <li key={d.id}>
            <button type="button" onClick={() => fly.current(d.id)} disabled={!d.pos} className={`flex w-full items-center gap-3 rounded-xl bg-white px-3 py-2 text-left text-sm ring-1 ${selected === d.id ? "ring-brand-600" : "ring-line"} disabled:opacity-60`}>
              <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: color(d) }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{d.name}</span>
                <span className="block text-xs text-muted">{d.plate ?? "No plate"} · {d.pos ? ago(d.seconds) : "no recent location"}</span>
                {d.pos && d.trip && <span className="block text-xs tabular-nums text-ink">{tripLine(d.trip)}</span>}
              </span>
              <span className="shrink-0 text-right text-xs">
                {d.pos && kmh(d) != null && <span className="block font-semibold tabular-nums">{kmh(d)} km/h</span>}
                {(d.netMs != null || d.silent) && <Signal ms={d.netMs} className="text-[11px] text-muted" />}
              </span>
            </button>
            {d.trip && <Link href={`/admin/rides/${d.trip.rideId}`} className="block px-3 py-1 text-xs font-medium text-brand-700 hover:underline">Follow {d.trip.passenger}&apos;s trip live →</Link>}
          </li>
        ))}
      </ul>
    </div>
  );
}
