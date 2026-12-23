"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { maplibregl } from "@/components/map/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";

export type MapDriver = {
  id: string;
  name: string;
  phone: string | null;
  plate: string | null;
  onTrip: boolean;
  pos: { lat: number; lng: number } | null;
  seconds: number | null;
  stale: boolean;
  speedKmh: number | null;
  /** The booking this chauffeur is driving, or the next one. */
  trip: { rideId: string; passenger: string; to: "pickup" | "drop" | null; km: number | null; minutes: number | null; approx: boolean } | null;
};

const STYLE = process.env.NEXT_PUBLIC_MAP_STYLE_LIGHT || "https://tiles.openfreemap.org/styles/positron";
const RIYADH: [number, number] = [46.6753, 24.7136];

const color = (d: MapDriver) => (d.stale ? "#a8a29e" : d.onTrip ? "#0ea5e9" : "#10b981");
const ago = (s: number | null) => (s == null ? "no location yet" : s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`);

const speed = (d: MapDriver) => (d.speedKmh == null || d.stale ? null : `${d.speedKmh} km/h`);
const tripLine = (t: NonNullable<MapDriver["trip"]>) =>
  t.to && t.km != null ? `${t.approx ? "~" : ""}${t.km} km · ${t.minutes} min to ${t.to === "pickup" ? "pickup" : "drop-off"}` : "At the pickup or on an hourly trip";

function popup(d: MapDriver) {
  const el = document.createElement("div");
  // textContent only: names and plates are typed by users
  for (const line of [d.name, d.plate, d.phone, d.trip && tripLine(d.trip), [d.onTrip ? "On a trip" : "Free", speed(d), ago(d.seconds)].filter(Boolean).join(" · ")]) {
    if (!line) continue;
    const row = document.createElement("div");
    row.textContent = line;
    el.appendChild(row);
  }
  return el;
}

export function DriverMap({ drivers }: { drivers: MapDriver[] }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const framed = useRef(false);
  const [selected, setSelected] = useState("");

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({ container: el.current, style: STYLE, center: RIYADH, zoom: 10, attributionControl: false, dragRotate: false });
    m.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current);
    map.current = m;
    const shown = markers.current;
    return () => {
      ro.disconnect();
      m.remove();
      shown.clear();
      map.current = null;
      framed.current = false;
    };
  }, []);

  // move the pins on every refresh; frame them only the first time so the admin's zoom and pan stay put
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const shown = markers.current;
    const here = drivers.filter((d) => d.pos);
    for (const [id, mk] of shown) {
      if (!here.some((d) => d.id === id)) {
        mk.remove();
        shown.delete(id);
      }
    }
    for (const d of here) {
      let mk = shown.get(d.id);
      if (!mk) {
        const dot = document.createElement("div");
        dot.className = "size-5 cursor-pointer rounded-full border-2 border-white shadow-md";
        mk = new maplibregl.Marker({ element: dot }).setLngLat([d.pos!.lng, d.pos!.lat]).setPopup(new maplibregl.Popup({ offset: 14 })).addTo(m);
        shown.set(d.id, mk);
      }
      mk.setLngLat([d.pos!.lng, d.pos!.lat]);
      mk.getElement().style.backgroundColor = color(d);
      mk.getElement().title = d.name;
      mk.getPopup().setDOMContent(popup(d));
    }
    if (!framed.current && here.length) {
      const b = new maplibregl.LngLatBounds();
      for (const d of here) b.extend([d.pos!.lng, d.pos!.lat]);
      m.fitBounds(b, { padding: 60, duration: 0, maxZoom: 14 });
      framed.current = true;
    }
  }, [drivers]);

  const focus = (d: MapDriver) => {
    if (!d.pos) return;
    setSelected(d.id);
    map.current?.flyTo({ center: [d.pos.lng, d.pos.lat], zoom: 15 });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <div ref={el} className="h-[70vh] w-full overflow-hidden rounded-2xl ring-1 ring-line" />
      <ul className="max-h-[70vh] space-y-2 overflow-y-auto">
        {drivers.length === 0 && <li className="text-sm text-muted">No active chauffeurs right now.</li>}
        {drivers.map((d) => (
          <li key={d.id}>
            <button type="button" onClick={() => focus(d)} disabled={!d.pos} className={`flex w-full items-center gap-3 rounded-xl bg-white px-3 py-2 text-left text-sm ring-1 ${selected === d.id ? "ring-brand-600" : "ring-line"} disabled:opacity-60`}>
              <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: color(d) }} />
              <span className="min-w-0">
                <span className="block truncate font-medium">{d.name}</span>
                <span className="block text-xs text-muted">{d.plate ?? "No plate"} · {d.pos ? ago(d.seconds) : "no recent location"}</span>
                {d.pos && d.trip && <span className="block text-xs tabular-nums text-ink">{tripLine(d.trip)}</span>}
              </span>
              {d.pos && speed(d) && <span className="ml-auto shrink-0 text-sm font-semibold tabular-nums">{speed(d)}</span>}
            </button>
            {d.trip && <Link href={`/admin/rides/${d.trip.rideId}`} className="block px-3 py-1 text-xs font-medium text-brand-700 hover:underline">Follow {d.trip.passenger}&apos;s trip live →</Link>}
          </li>
        ))}
      </ul>
    </div>
  );
}
