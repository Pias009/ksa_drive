import "server-only";
import { db } from "@/lib/db";
import { gpsState, type GpsState } from "@/lib/gps-status";
import { getTimings } from "@/lib/timings-store";

export type GpsRow = {
  id: string;
  name: string;
  phone: string | null;
  plate: string | null;
  onTrip: boolean;
  state: GpsState;
  /** seconds since the last good position */
  age: number | null;
  /** seconds since the phone reported the problem */
  problemAge: number | null;
  accuracy: number | null;
  source: string | null;
  lat: number | null;
  lng: number | null;
};
export type GpsReport = { everySec: number; at: string; dbMs: number; offline: number; rows: GpsRow[] };

const ORDER: GpsState[] = ["BLOCKED", "GPS_OFF", "UNSUPPORTED", "NO_ANSWER", "NO_SIGNAL", "LOST", "NEVER", "LATE", "WORKING"];

/** GPS health of every active chauffeur, problems first. */
export async function gpsReport(): Promise<GpsReport> {
  const started = performance.now();
  const [{ gpsEverySec }, list, offline] = await Promise.all([
    getTimings(),
    db.driverProfile.findMany({
      where: { availability: { in: ["ONLINE", "ON_TRIP"] } },
      select: { id: true, plateNumber: true, availability: true, lat: true, lng: true, locAt: true, gpsProblem: true, gpsProblemAt: true, gpsAccuracy: true, gpsSource: true, user: { select: { name: true, phone: true } } },
    }),
    db.driverProfile.count({ where: { availability: "OFFLINE", verification: "APPROVED" } }),
  ]);
  const dbMs = Math.round(performance.now() - started);
  const now = Date.now();
  const since = (d: Date | null) => (d ? Math.max(0, Math.round((now - d.getTime()) / 1000)) : null);
  const rows = list.map((d): GpsRow => ({
    id: d.id,
    name: d.user.name,
    phone: d.user.phone,
    plate: d.plateNumber,
    onTrip: d.availability === "ON_TRIP",
    state: gpsState(d, gpsEverySec, now),
    age: since(d.locAt),
    problemAge: since(d.gpsProblemAt),
    accuracy: d.gpsAccuracy === null ? null : Math.round(d.gpsAccuracy),
    source: d.gpsSource,
    lat: d.lat,
    lng: d.lng,
  }));
  rows.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.name.localeCompare(b.name));
  return { everySec: gpsEverySec, at: new Date(now).toISOString(), dbMs, offline, rows };
}
