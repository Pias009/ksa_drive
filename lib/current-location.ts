// One-time device location for the booking screens. Read only when the passenger taps a button (or, if they already
// allowed location for this site, once when the booking page opens). Nothing is tracked or sent in the background.
//
// Why not a single getCurrentPosition: a phone's FIRST fix usually comes from Wi-Fi / cell towers (often 100 m – 2 km
// off) and a cached one can be from somewhere else entirely. So we listen for a few seconds, never accept a cached
// fix, keep the most accurate reading and stop as soon as the real GPS has locked on.

export type Spot = { lat: number; lng: number; accuracy: number };

/** accuracy (metres) we treat as "exact": stop listening at once */
export const GOOD_M = 25;
/** above this the spot is only approximate: ask the passenger to check it on the map */
export const ROUGH_M = 100;

let last: (Spot & { at: number }) | null = null;

/** The last spot read on this page, if it is less than 3 minutes old (used to rank search results near the passenger). */
export function lastSpot(): Spot | null {
  return last && Date.now() - last.at < 3 * 60_000 ? { lat: last.lat, lng: last.lng, accuracy: last.accuracy } : null;
}

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;

function message(e: GeolocationPositionError | null): string {
  if (e?.code === 1) return "Location is blocked. Allow location for this site in your browser settings, or search a place.";
  if (e?.code === 3) return "Getting your location took too long. Try again outside or near a window, or search a place.";
  return "Couldn't find your location. Turn on location (GPS) and try again.";
}

/**
 * Reads the device location as exactly as the phone can, in at most `maxWaitMs`.
 * `onFix` gets each better reading while waiting (e.g. to move the map right away and refine it).
 */
export function getCurrentSpot(opts: { maxWaitMs?: number; onFix?: (s: Spot) => void } = {}): Promise<Spot> {
  const maxWait = opts.maxWaitMs ?? 12_000;
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("Location isn't available on this device. Search a place or drop a pin."));
      return;
    }
    const started = Date.now();
    let best: Spot | null = null;
    let lastErr: GeolocationPositionError | null = null;
    let done = false;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const finish = () => {
      if (done) return;
      done = true;
      navigator.geolocation.clearWatch(watch);
      timers.forEach(clearTimeout);
      if (best) {
        last = { ...best, at: Date.now() };
        resolve(best);
      } else reject(new Error(message(lastErr)));
    };
    // good enough for the time spent: exact at once, ±60 m after 4 s, ±150 m after 8 s, anything at the end
    const settled = () => {
      if (!best) return false;
      const t = Date.now() - started;
      return best.accuracy <= GOOD_M || (t >= 4000 && best.accuracy <= 60) || (t >= 8000 && best.accuracy <= 150);
    };

    const watch = navigator.geolocation.watchPosition(
      (p) => {
        const s: Spot = { lat: round6(p.coords.latitude), lng: round6(p.coords.longitude), accuracy: Math.max(1, Math.round(p.coords.accuracy)) };
        if (!best || s.accuracy <= best.accuracy) {
          best = s;
          opts.onFix?.(s);
        }
        if (settled()) finish();
      },
      (e) => {
        lastErr = e;
        if (e.code === e.PERMISSION_DENIED) finish(); // no point waiting
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: maxWait },
    );
    // a phone standing still may not send another reading: check again at the steps above
    for (const at of [4000, 8000]) timers.push(setTimeout(() => settled() && finish(), at));
    timers.push(setTimeout(finish, maxWait));
  });
}

/** True when the passenger already allowed location for this site (so reading it shows no prompt). */
export async function locationAllowed(): Promise<boolean> {
  try {
    const p = await navigator.permissions?.query({ name: "geolocation" as PermissionName });
    return p?.state === "granted";
  } catch {
    return false;
  }
}
