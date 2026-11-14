// One-time device location for the booking screens. Read only when the passenger taps a button (or, if they already
// allowed location for this site, once when the booking page opens). Nothing is tracked or sent in the background.

export type Spot = { lat: number; lng: number; accuracy: number };

export function getCurrentSpot(): Promise<Spot> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) return reject(new Error("Location isn't available on this device. Search a place or drop a pin."));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6, accuracy: Math.round(p.coords.accuracy) }),
      (e) =>
        reject(
          new Error(
            e.code === e.PERMISSION_DENIED
              ? "Location is blocked. Allow location for this site in your browser settings, or search a place."
              : e.code === e.TIMEOUT
                ? "Getting your location took too long. Try again or search a place."
                : "Couldn't find your location. Turn on location (GPS) and try again.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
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
