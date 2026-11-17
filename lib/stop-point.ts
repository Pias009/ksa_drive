type Pinned = { pickupLat: number | null; pickupLng: number | null; dropLat?: number | null; dropLng?: number | null };

/**
 * Where a ride stop really is: the passenger's exact pickup pin for the first stop, their exact drop-off pin
 * (on the nearest road) for the last stop, otherwise the saved place's point.
 */
export function stopPoint(r: Pinned, i: number, count: number, place: { lat: number; lng: number }) {
  if (i === 0 && r.pickupLat != null && r.pickupLng != null) return { lat: r.pickupLat, lng: r.pickupLng, pinned: true };
  if (i === count - 1 && i > 0 && r.dropLat != null && r.dropLng != null) return { lat: r.dropLat, lng: r.dropLng, pinned: true };
  return { lat: place.lat, lng: place.lng, pinned: false };
}

/**
 * Headline + details of a pinned pickup / drop-off, from the label saved at booking
 * ("Olaya Street · near Kingdom Centre, 80 m · Al Ulayya"). Null when the stop isn't pinned or has no label,
 * so the saved place's name is shown instead (it can be far from a pin).
 */
export function pinnedLabel(r: Pinned & { pickupNote?: string | null; dropNote?: string | null }, i: number, count: number) {
  const pinned = stopPoint(r, i, count, { lat: 0, lng: 0 }).pinned;
  const note = !pinned ? null : i === 0 ? r.pickupNote : r.dropNote;
  if (!note || note === "Exact spot pinned on map") return null;
  const [head, ...rest] = note.split(" · ");
  return {
    name: head.startsWith("near ") ? `Near ${head.slice(5)}` : head,
    sub: rest.join(" · ") || null,
  };
}
