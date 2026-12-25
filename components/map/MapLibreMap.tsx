"use client";

import { maplibregl } from "@/components/map/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { Roads } from "@/components/map/road-snap";
import { CarTrack, type CarReport } from "@/lib/car-track";
import { cutLine, pointToPolyline, type LatLng } from "@/lib/geo";
import { segmentsNear, toSegments, type Segment } from "@/lib/road-match";

export type MapPoint = {
  lat: number;
  lng: number;
  kind: "pickup" | "stop" | "drop" | "car" | "me";
  label?: string;
};

export type RouteInfo = { km: number; minutes: number; approx: boolean };

/** A car that moves: `heading` in degrees (0 = north), greyed out when `stale`. */
export type LiveCar = {
  lat: number;
  lng: number;
  heading: number | null;
  stale: boolean;
  label?: string;
  speedKmh?: number | null;
  /** when the position came in, and how old it was when it was sent here (ms) */
  at?: number;
  ageMs?: number;
  /** metres */
  accuracy?: number | null;
};

export type MapProps = {
  points: MapPoint[];
  car?: LiveCar | null;
  /** Road route the car is driving, [lat, lng], and how much of it is behind the car. Only the part ahead is drawn. */
  carLine?: [number, number][] | null;
  carAlongKm?: number;
  /** Draw the road route through pickup → stops → drop. */
  route?: boolean;
  /** Show the viewer's live location (browser GPS) as a pulsing dot. */
  live?: boolean;
  onLocate?: (p: { lat: number; lng: number; accuracy: number }) => void;
  onRouteInfo?: (r: RouteInfo | null) => void;
  /** Show a "37.0 km · 37 min" chip on the map. */
  stats?: boolean;
  theme?: "dark" | "light";
  /** Show +/- zoom buttons (default: light maps only, dark maps use pinch/scroll like Uber). */
  zoomButtons?: boolean;
  className?: string;
};

// Free vector tiles from OpenFreeMap (no API key). "dark" is a near-black, low-clutter
// style close to Uber's map; "positron" is the light equivalent used in the admin panel.
const STYLES = {
  dark: process.env.NEXT_PUBLIC_MAP_STYLE_DARK || "https://tiles.openfreemap.org/styles/dark",
  light: process.env.NEXT_PUBLIC_MAP_STYLE_LIGHT || "https://tiles.openfreemap.org/styles/positron",
};
const RIYADH: [number, number] = [46.6753, 24.7136]; // lng, lat
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

/** Uber-like polish: English labels, no POI icons, muted colours. */
function restyle(map: maplibregl.Map, theme: "dark" | "light") {
  const style = map.getStyle();
  for (const layer of style.layers ?? []) {
    const id = layer.id;
    if (layer.type === "symbol") {
      if (/poi|transit|housenumber|aerodrome/i.test(id)) {
        map.setLayoutProperty(id, "visibility", "none");
        continue;
      }
      if (map.getLayoutProperty(id, "text-field") != null) {
        map.setLayoutProperty(id, "text-field", ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]]);
        if (theme === "dark") {
          map.setPaintProperty(id, "text-color", /place|city|town/i.test(id) ? "#c8c8cc" : "#8e8e93");
          map.setPaintProperty(id, "text-halo-color", "#0c0c0c");
        }
      }
    }
    if (theme === "dark") {
      if (layer.type === "fill" && /^water/i.test(id)) map.setPaintProperty(id, "fill-color", "#101a22");
      if (layer.type === "line" && /motorway|trunk|primary/i.test(id) && !/casing|tunnel/i.test(id)) map.setPaintProperty(id, "line-color", "#3a3c40");
      if (layer.type === "line" && /secondary|tertiary/i.test(id) && !/casing|tunnel/i.test(id)) map.setPaintProperty(id, "line-color", "#2c2e31");
    }
  }
}

function pinElement(p: MapPoint, n: number, theme: "dark" | "light") {
  const wrap = document.createElement("div");
  wrap.className = `otg-mk otg-mk-${theme}`;
  const pin = document.createElement("div");
  if (p.kind === "pickup") pin.className = "otg-p otg-p-pickup";
  else if (p.kind === "drop") pin.className = "otg-p otg-p-drop";
  else if (p.kind === "stop") {
    pin.className = "otg-p otg-p-stop";
    pin.textContent = String(n);
  } else if (p.kind === "car") {
    pin.className = "otg-p otg-p-car";
    pin.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 17h14M3 17v-4.5l2.2-5A2 2 0 0 1 7 6.3h10a2 2 0 0 1 1.8 1.2l2.2 5V17"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>`;
  } else {
    pin.className = "otg-me";
    pin.appendChild(document.createElement("span"));
  }
  wrap.appendChild(pin);
  // pickup & drop are tall pins: head, stem, and a ground dot at the exact spot
  if (p.kind === "pickup" || p.kind === "drop") {
    wrap.classList.add("otg-tall");
    const stem = document.createElement("div");
    stem.className = "otg-stem";
    const foot = document.createElement("div");
    foot.className = "otg-foot";
    wrap.append(stem, foot);
  }
  if (p.label && (p.kind === "pickup" || p.kind === "drop")) {
    const chip = document.createElement("div");
    chip.className = "otg-chip";
    chip.textContent = p.label;
    wrap.appendChild(chip);
  } else if (p.label) {
    wrap.title = p.label;
  }
  return wrap;
}

function circlePolygon(lng: number, lat: number, meters: number): GeoJSON.Feature {
  const coords: [number, number][] = [];
  const dLat = meters / 111320;
  const dLng = meters / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    coords.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [coords] } };
}

function carElement() {
  const el = document.createElement("div");
  el.className = "otg-car";
  // seen from above, nose up: the marker is turned to the driving direction
  el.innerHTML = `<svg viewBox="0 0 24 44" width="24" height="44" aria-hidden="true"><rect x="2" y="1.5" width="20" height="41" rx="7.5" fill="currentColor" stroke="#fff" stroke-width="2"/><path d="M5.5 14.5c2-1.8 11-1.8 13 0l-1.4 5.2H6.9z" fill="#fff" fill-opacity=".85"/><path d="M6.6 35.2h10.8l1-4.2H5.6z" fill="#fff" fill-opacity=".6"/></svg>`;
  return el;
}

/** Vector map with ride pins. Import through <MapView> (client-only). */
export function MapLibreMap({ points, car = null, carLine = null, carAlongKm = 0, route = false, live = false, onLocate, onRouteInfo, stats = false, theme = "dark", zoomButtons, className = "" }: MapProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const meMarker = useRef<maplibregl.Marker | null>(null);
  const meFixed = useRef(false);
  const carMarker = useRef<maplibregl.Marker | null>(null);
  const track = useRef<CarTrack | null>(null);
  const engine = useRef<{ near: (p: LatLng) => Segment[]; drawLine: () => void; go: () => void } | null>(null);
  const moved = useRef(false); // the viewer panned or zoomed: leave the view alone
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [info, setInfo] = useState<RouteInfo | null>(null);
  const [geoError, setGeoError] = useState(false);
  const onLocateRef = useRef(onLocate);
  const onRouteRef = useRef(onRouteInfo);
  useEffect(() => {
    onLocateRef.current = onLocate;
    onRouteRef.current = onRouteInfo;
  });

  // Create the map once per theme.
  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({
      container: el.current,
      style: STYLES[theme],
      center: RIYADH,
      zoom: 11,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    // the stats chip (km · price) sits top-left, so the map credits move to the bottom-left when it is shown
    m.addControl(new maplibregl.AttributionControl({ compact: true }), stats ? "bottom-left" : "top-left");
    if (zoomButtons ?? theme === "light") m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    const byHand = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) moved.current = true;
    };
    m.on("dragstart", byHand);
    m.on("zoomstart", byHand);
    m.on("load", () => {
      // keep the (required) map credit collapsed to its small "i" button
      el.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      restyle(m, theme);
      // dotted link from a pin inside a building (or a place's centre) to where the road route starts/ends
      m.addSource("route-walk", { type: "geojson", data: EMPTY });
      m.addLayer({
        id: "route-walk",
        type: "line",
        source: "route-walk",
        layout: { "line-cap": "round" },
        paint: { "line-color": theme === "dark" ? "#d4d4d8" : "#52525b", "line-width": 3, "line-dasharray": [0.1, 2] },
      });
      m.addSource("route", { type: "geojson", data: EMPTY });
      m.addLayer({ id: "route-casing", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": theme === "dark" ? "#000000" : "#ffffff", "line-width": 9 } });
      m.addLayer({
        id: "route-line",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": theme === "dark" ? "#ffffff" : "#000000", "line-width": 4.5 },
      });
      m.addSource("car-line", { type: "geojson", data: EMPTY });
      m.addLayer({ id: "car-line", type: "line", source: "car-line", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#12807f", "line-width": 5.5 } });
      m.addSource("me-acc", { type: "geojson", data: EMPTY });
      m.addLayer({ id: "me-acc", type: "fill", source: "me-acc", paint: { "fill-color": "#3b82f6", "fill-opacity": 0.14 } });
      setReady(true);
    });
    map.current = m;
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      markers.current.forEach((mk) => mk.remove());
      markers.current = [];
      meMarker.current = null;
      carMarker.current = null;
      m.remove();
      map.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  const pointsKey = points.map((p) => `${p.kind}:${p.lat.toFixed(5)},${p.lng.toFixed(5)}:${p.label ?? ""}`).join("|");

  // Pins + fit bounds.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    markers.current.forEach((mk) => mk.remove());
    let stopNo = 0;
    markers.current = points.map((p) => {
      if (p.kind === "stop") stopNo++;
      const tall = p.kind === "pickup" || p.kind === "drop";
      return new maplibregl.Marker({ element: pinElement(p, stopNo, theme), anchor: tall ? "bottom" : "center" }).setLngLat([p.lng, p.lat]).addTo(m);
    });
    if (points.length === 1) m.jumpTo({ center: [points[0].lng, points[0].lat], zoom: 14 });
    else if (points.length > 1) {
      const b = new maplibregl.LngLatBounds();
      points.forEach((p) => b.extend([p.lng, p.lat]));
      m.fitBounds(b, { padding: { top: 110, bottom: stats ? 80 : 50, left: 50, right: 50 }, maxZoom: 15, duration: 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointsKey, theme]);

  // The moving car: drives on along its road between the phone's reports (lib/car-track.ts).
  const { lat: carLat, lng: carLng, heading: carHeading = null, stale: carStale = false, label: carLabel, speedKmh: carSpeed = null, at: carAt = null, ageMs: carAge = null, accuracy: carAccuracy = null } = car ?? {};
  const routeRoads = useMemo(() => (carLine ? toSegments(carLine.map(([lat, lng]) => ({ lat, lng }))) : []), [carLine]);
  const line = useRef({ carLine, carAlongKm, routeRoads });
  useEffect(() => {
    line.current = { carLine, carAlongKm, routeRoads };
  });

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const tileRoads = new Roads(m);
    let frame = 0;
    let last = 0;
    let lookedAt = 0;
    let lineAt = 0;

    const near = (p: LatLng) => [...tileRoads.near(p), ...segmentsNear(line.current.routeRoads, p)];
    /** the road still ahead starts at the car as it is drawn */
    const drawLine = () => {
      const { carLine: all, carAlongKm: reported } = line.current;
      const src = m.getSource("car-line") as maplibregl.GeoJSONSource | undefined;
      const pts = all?.map(([lat, lng]) => ({ lat, lng })) ?? [];
      let from = reported;
      if (track.current && pts.length > 1) {
        const start = Math.max(0, reported - 0.1);
        const at = pointToPolyline(track.current.now, cutLine(pts, start, reported + 0.4));
        if (at.distanceKm < 0.05) from = start + at.alongKm;
      }
      const left = cutLine(pts, from);
      src?.setData(left.length > 1 ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: left.map((p) => [p.lng, p.lat]) } } : EMPTY);
    };
    const render = () => {
      const t = performance.now();
      const dt = (t - last) / 1000;
      last = t;
      const c = track.current;
      const marker = carMarker.current;
      if (!c || !marker) {
        frame = 0;
        return;
      }
      if (t - lookedAt > 500) {
        lookedAt = t;
        c.roads = near(c.p);
      }
      const moving = c.step(t, dt);
      marker.setLngLat([c.now.lng, c.now.lat]).setRotation(c.heading);
      if (t - lineAt > 1000 || !moving) {
        lineAt = t;
        drawLine();
      }
      frame = moving ? requestAnimationFrame(render) : 0;
    };
    engine.current = {
      near,
      drawLine,
      go: () => {
        if (frame) return;
        last = performance.now();
        frame = requestAnimationFrame(render);
      },
    };
    return () => {
      cancelAnimationFrame(frame);
      engine.current = null;
      track.current = null;
    };
  }, [ready]);

  // A new report from the car.
  useEffect(() => {
    const m = map.current;
    const e = engine.current;
    if (!m || !ready || !e) return;
    if (carLat == null || carLng == null) {
      carMarker.current?.remove();
      carMarker.current = null;
      track.current = null;
      return;
    }
    const to = { lat: carLat, lng: carLng };
    const fit = (duration: number) => {
      const b = new maplibregl.LngLatBounds();
      [...points, to].forEach((p) => b.extend([p.lng, p.lat]));
      m.fitBounds(b, { padding: { top: 90, bottom: 50, left: 50, right: 50 }, maxZoom: 15, duration });
    };
    const report: CarReport = { pos: to, speed: carSpeed, heading: carHeading, at: carAt, seconds: carAge == null ? null : carAge / 1000, stale: carStale, accuracy: carAccuracy };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = performance.now();
    if (track.current && !still) track.current.update(report, t);
    else track.current = new CarTrack(report, e.near(to), t);
    const { now, heading } = track.current;
    if (!carMarker.current) {
      carMarker.current = new maplibregl.Marker({ element: carElement(), anchor: "center", rotationAlignment: "map" }).setLngLat([now.lng, now.lat]).addTo(m);
      if (!moved.current) fit(0);
    } else if (!moved.current && !m.getBounds().contains([to.lng, to.lat])) fit(600);
    const el = carMarker.current.getElement();
    el.classList.toggle("otg-car-stale", carStale);
    el.title = carLabel ?? "Chauffeur's car";
    if (still) {
      carMarker.current.setLngLat([now.lng, now.lat]).setRotation(heading);
      e.drawLine();
    } else e.go();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carLat, carLng, carHeading, carSpeed, carAt, carStale, carLabel, ready]);

  useEffect(() => {
    if (ready) engine.current?.drawLine();
  }, [carLine, carAlongKm, ready]);

  // Road route.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const src = m.getSource("route") as maplibregl.GeoJSONSource | undefined;
    const walk = m.getSource("route-walk") as maplibregl.GeoJSONSource | undefined;
    const stopsOnly = points.filter((p) => p.kind === "pickup" || p.kind === "stop" || p.kind === "drop");
    if (!route || stopsOnly.length < 2) {
      src?.setData(EMPTY);
      walk?.setData(EMPTY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- no route to ask for: clear the last one
      setInfo(null);
      onRouteRef.current?.(null);
      return;
    }
    const ctrl = new AbortController();
    type RouteRes = { km?: number; minutes?: number; coords?: [number, number][] };
    const url = `/api/route?pts=${stopsOnly.map((p) => `${p.lat},${p.lng}`).join(";")}`;
    const get = () => fetch(url, { signal: ctrl.signal }).then((r) => r.json() as Promise<RouteRes>);
    const ok = (d: RouteRes) => Boolean(d.coords?.length && d.km != null && d.minutes != null);
    const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
    // the free routing servers fail now and then: try once more before giving up
    get()
      .then(async (d) => (ok(d) ? d : (await wait(1500), get())))
      .then((d) => {
        if (ctrl.signal.aborted) return;
        let r: RouteInfo;
        if (ok(d)) {
          const coords = d.coords!.map(([la, ln]) => [ln, la] as [number, number]);
          r = { km: d.km!, minutes: d.minutes!, approx: false };
          src?.setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } });
          // the road route starts/ends at the nearest road; link it to a pin inside a building with a short dotted line
          const first = stopsOnly[0];
          const last = stopsOnly[stopsOnly.length - 1];
          const links: [number, number][][] = [];
          const far = (p: MapPoint, c: [number, number]) => new maplibregl.LngLat(p.lng, p.lat).distanceTo(new maplibregl.LngLat(c[0], c[1])) > 15;
          if (far(first, coords[0])) links.push([[first.lng, first.lat], coords[0]]);
          if (far(last, coords[coords.length - 1])) links.push([coords[coords.length - 1], [last.lng, last.lat]]);
          walk?.setData(links.length ? { type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: links } } : EMPTY);
        } else {
          // no road route available: never draw a straight line through buildings, only estimate the distance
          src?.setData(EMPTY);
          walk?.setData(EMPTY);
          let km = 0;
          for (let i = 1; i < stopsOnly.length; i++) km += new maplibregl.LngLat(stopsOnly[i - 1].lng, stopsOnly[i - 1].lat).distanceTo(new maplibregl.LngLat(stopsOnly[i].lng, stopsOnly[i].lat)) / 1000;
          km = Math.round(km * 1.3 * 10) / 10;
          r = { km, minutes: Math.round((km / 40) * 60), approx: true };
        }
        setInfo(r);
        onRouteRef.current?.(r);
      })
      .catch(() => {});
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointsKey, route, ready]);

  // Live location (only while this map is open).
  useEffect(() => {
    if (!live || !ready || !("geolocation" in navigator)) return;
    const m = map.current!;
    // last reading shown: a much rougher one (Wi-Fi / cell fallback) right after a GPS fix would make the dot jump
    let shown: { accuracy: number; at: number } | null = null;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude: lat, longitude: lng, accuracy } = pos.coords;
        if (shown && accuracy > Math.max(50, shown.accuracy * 3) && pos.timestamp - shown.at < 20_000) return;
        shown = { accuracy, at: pos.timestamp };
        if (!meMarker.current) {
          meMarker.current = new maplibregl.Marker({ element: pinElement({ lat, lng, kind: "me", label: "You are here" }, 0, theme), anchor: "center" }).setLngLat([lng, lat]).addTo(m);
        } else meMarker.current.setLngLat([lng, lat]);
        (m.getSource("me-acc") as maplibregl.GeoJSONSource | undefined)?.setData(circlePolygon(lng, lat, Math.min(accuracy, 500)));
        setMe({ lat, lng });
        setGeoError(false);
        onLocateRef.current?.({ lat, lng, accuracy });
        if (!meFixed.current && points.length === 0) m.jumpTo({ center: [lng, lat], zoom: 15 });
        meFixed.current = true;
      },
      () => setGeoError(true),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
    return () => {
      navigator.geolocation.clearWatch(id);
      meMarker.current?.remove();
      meMarker.current = null;
      // the map may already be destroyed (unmount runs the map cleanup first)
      if (map.current === m && m.getStyle()) (m.getSource("me-acc") as maplibregl.GeoJSONSource | undefined)?.setData(EMPTY);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, ready]);

  return (
    <div className={`relative isolate overflow-hidden ${theme === "dark" ? "bg-[#0c0c0c]" : "bg-[#f2f3f0]"} ${className}`}>
      {/* h-full/w-full matter: maplibre's CSS forces position:relative on the container */}
      <div ref={el} className="absolute inset-0 h-full w-full" />
      {live && (
        <button
          type="button"
          onClick={() => me && map.current?.flyTo({ center: [me.lng, me.lat], zoom: 16 })}
          className="absolute right-3 top-3 z-10 flex size-10 items-center justify-center rounded-full bg-[#fff] text-[#0b0b0c] shadow-lg"
          aria-label="Show my location"
          title={geoError ? "Location is off. Allow location in your browser." : "My location"}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </svg>
          {geoError && <span className="absolute -right-0.5 -top-0.5 size-3 rounded-full bg-rose-500 ring-2 ring-white" />}
        </button>
      )}
      {stats && info && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center">
          <span className="rounded-full bg-white/95 px-4 py-2 text-sm font-semibold text-black shadow-lg ring-1 ring-black/10">
            ⇅ {info.approx ? "~" : ""}
            {info.km} km · {info.minutes} min
          </span>
        </div>
      )}
    </div>
  );
}
