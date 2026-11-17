// How a pinned spot reads in the passenger UI (pin picker, pickup / drop-off boxes, review). Client-safe.

/** What /api/route/nearest says is around a point (OpenStreetMap). */
export type SpotAbout = { road: string | null; roadAr: string | null; landmark: string | null; landmarkM: number | null; area: string | null };

export type SpotText = { title: string; sub: string | null; ar: string | null };

/**
 * Headline = the road ("Al Olaya Street"), else a landmark, else the nearest saved place.
 * Details = "near VOX Cinemas (58 m) · Al Ulayya".
 */
export function spotText(a: SpotAbout | null | undefined, fallbackPlace?: string | null): SpotText | null {
  const title = a?.road ?? (a?.landmark ? `Near ${a.landmark}` : fallbackPlace ? `Near ${fallbackPlace}` : null);
  if (!title) return null;
  const sub = [
    a?.road && a.landmark ? `near ${a.landmark}${a.landmarkM != null && a.landmarkM >= 20 ? ` (${a.landmarkM} m)` : ""}` : null,
    a?.area,
  ]
    .filter(Boolean)
    .join(" · ");
  return { title, sub: sub || null, ar: a?.road ? a.roadAr : null };
}

/** Ask the server what's at a point (road, landmark, area). Null if it can't tell. */
export async function fetchSpot(p: { lat: number; lng: number }, signal?: AbortSignal): Promise<SpotAbout | null> {
  try {
    const r = await (await fetch(`/api/route/nearest?lat=${p.lat}&lng=${p.lng}`, { signal })).json();
    if (!r || r.error) return null;
    return { road: r.road ?? null, roadAr: r.roadAr ?? null, landmark: r.landmark ?? null, landmarkM: r.landmarkM ?? null, area: r.area ?? null };
  } catch {
    return null;
  }
}

export const pointKey = (p: { lat: number; lng: number }) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
