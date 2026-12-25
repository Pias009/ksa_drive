"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createCarLayer } from "@/components/map/car-layer";
import { maplibregl } from "@/components/map/maplibre";
import { Roads } from "@/components/map/road-snap";
import { createSpeedometer } from "@/components/map/speedometer";
import { Signal } from "@/components/Signal";
import { CarTrack, type CarReport } from "@/lib/car-track";
import type { LatLng } from "@/lib/geo";
import { PingMeter } from "@/lib/signal";
import "maplibre-gl/dist/maplibre-gl.css";

export type MapDriver = {
  id: string;
  name: string;
  phone: string | null;
  plate: string | null;
  onTrip: boolean;
  pos: LatLng | null;
  /** of the position, in metres */
  accuracy: number | null;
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
const tripLine = (t: NonNullable<MapDriver["trip"]>) =>
  t.to && t.km != null ? `${t.approx ? "~" : ""}${t.km} km · ${t.minutes} min to ${t.to === "pickup" ? "pickup" : "drop-off"}` : "At the pickup or on an hourly trip";
const turn = (from: number, to: number) => ((to - from + 540) % 360) - 180;

const reportOf = (d: MapDriver): CarReport => ({ pos: d.pos!, speed: d.speed, heading: d.heading, at: d.at, seconds: d.seconds, stale: d.stale, accuracy: d.accuracy });

type Car = {
  d: MapDriver;
  track: CarTrack;
  /** speed on the dial, easing towards the reported one */
  dialSpeed: number;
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
    let camOff: LatLng | null = null;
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
        if (look && roads.current) c.track.roads = roads.current.near(c.track.p);
        const reads = kmh(c.d) == null ? null : c.d.speed!;
        c.dialSpeed += ((reads ?? 0) - c.dialSpeed) * ease * 0.7;
        if (Math.abs((reads ?? 0) - c.dialSpeed) < 0.3) c.dialSpeed = reads ?? 0;
        c.dial.speed(reads == null ? null : c.dialSpeed);
        if (c.track.step(t, dt) || c.dialSpeed !== (reads ?? 0)) moving = true;
        c.label.setLngLat([c.track.now.lng, c.track.now.lat]);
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
          const off = camOff ?? { lat: at.lat - f.track.now.lat, lng: at.lng - f.track.now.lng };
          const left = resumed ? 0 : Math.exp(-dt / 0.35);
          camOff = { lat: off.lat * left, lng: off.lng * left };
          const bearing = m.getBearing();
          const next =
            view.current === "orbit" ? bearing + ORBIT_DEG_S * Math.min(dt, 0.05) : bearing + turn(bearing, view.current === "drone" ? f.track.heading : 0) * (1 - Math.exp(-dt / 0.9));
          const settled = view.current !== "orbit" && Math.abs(turn(bearing, next)) < 0.01 && Math.abs(camOff.lat) + Math.abs(camOff.lng) < 1e-7;
          if (moving || !settled) {
            m.jumpTo({ center: [f.track.now.lng + camOff.lng, f.track.now.lat + camOff.lat], bearing: next });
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
      m.addLayer(createCarLayer(() => [...shown].map(([id, c]) => ({ id, ...c.track.now, heading: c.track.heading, color: color(c.d) })), CAR_PX));
      setReady(true);
    });
    // more roads are loaded after zooming in or moving: look again which one each car is on
    m.on("idle", () => {
      let news = false;
      for (const c of shown.values()) {
        const near = roads.current?.near(c.track.p) ?? [];
        if (near.length !== c.track.roads.length) news = true;
        c.track.roads = near;
      }
      if (news) draw.current();
    });
    // 3D layers have no click events of their own: find the car, or its dial above it, under the pointer
    const carAt = (x: number, y: number) => {
      let best = "";
      let bestPx = Infinity;
      for (const [id, c] of shown) {
        const p = m.project([c.track.now.lng, c.track.now.lat]);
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
      const goal = c.track.ahead(FLY_MS / 1000);
      m.scrollZoom.enable({ around: "center" }); // zooming keeps the car in place
      flyUntil = performance.now() + FLY_MS;
      m.flyTo({
        center: [goal.lng, goal.lat],
        zoom: v.zoom,
        pitch: v.pitch,
        bearing: to === "top" ? 0 : c.track.heading,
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
      if (!c) {
        const dial = createSpeedometer();
        const track = new CarTrack(reportOf(d), roads.current?.near(d.pos!) ?? [], t);
        const label = new maplibregl.Marker({ element: dial.el, anchor: "bottom", offset: [0, -54] }).setLngLat([track.now.lng, track.now.lat]).addTo(m);
        dial.info(d.name.split(" ")[0], d.netMs, d.silent);
        shown.set(d.id, { d, track, dialSpeed: kmh(d) ?? 0, dial, label });
        continue;
      }
      c.track.update(reportOf(d), t);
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
