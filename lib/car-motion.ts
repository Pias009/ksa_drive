import { bearing, haversineKm, type LatLng } from "@/lib/geo";

// Speed and direction of a chauffeur's car from what the phone reports. Phones often leave the speed out
// (many browsers, and iPhones that stand still), so it is worked out from the last two positions then.

type Before = { lat: number | null; lng: number | null; locAt: Date | null; heading: number | null } | null;
type Report = LatLng & { accuracy: number | null; speedMps: unknown; heading: unknown };

/** Slower than this the GPS direction is noise. */
const STILL_KMH = 4;
const MAX_KMH = 220;

export function carMotion(before: Before, now: Report, atMs: number): { speedKmh: number | null; heading: number | null } {
  const reported = typeof now.speedMps === "number" && now.speedMps >= 0 && now.speedMps * 3.6 <= MAX_KMH ? now.speedMps * 3.6 : null;
  const reportedHeading = typeof now.heading === "number" && now.heading >= 0 && now.heading <= 360 ? now.heading % 360 : null;

  let derived: number | null = null;
  let course: number | null = null;
  if (before?.lat != null && before.lng != null && before.locAt) {
    const from = { lat: before.lat, lng: before.lng };
    const sec = (atMs - before.locAt.getTime()) / 1000;
    const metres = haversineKm(from, now) * 1000;
    const moved = metres > Math.max(8, Math.min(now.accuracy ?? 0, 30)); // less is the position wandering
    if (sec >= 2 && sec <= 60) {
      const kmh = moved ? (metres / sec) * 3.6 : 0;
      if (kmh <= MAX_KMH) derived = kmh; // more is a jump, not driving
    }
    if (moved) course = bearing(from, now);
  }
  const speed = reported ?? derived;
  const driving = speed != null && speed >= STILL_KMH;
  return {
    speedKmh: speed == null ? null : driving ? Math.round(speed) : 0,
    heading: (driving ? (reportedHeading ?? course) : null) ?? before?.heading ?? null,
  };
}
