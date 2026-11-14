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
