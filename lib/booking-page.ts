import "server-only";
import { redirect } from "next/navigation";
import type { BookingInit, TripType } from "@/components/passenger/BookingFlow";
import { requirePassenger } from "@/lib/auth";
import { getActiveRide, getBookingConfig, getDestinationInit, getPinInit, getRebookInit } from "@/lib/booking";
import { unratedRide } from "@/lib/ride-rules";
import { getSettings } from "@/lib/settings";

export const BOOK_PATH: Record<TripType, string> = { STANDARD: "/ride/book", RIYADH_DISTRICT: "/ride/book/district", HOURLY: "/ride/book/hourly" };

/**
 * Shared loader for the three booking pages (Riyadh ride, hourly, city to city). Each page has one trip type; a rebook or
 * destination link meant for the other type is redirected to the right page.
 */
export async function loadBookingPage(sp: Record<string, string | string[] | undefined>, tripType: TripType) {
  const user = await requirePassenger();
  // admins can switch hourly booking off (Admin → Hourly bookings)
  if (tripType === "HOURLY" && !(await getSettings()).hourlyEnabled) redirect(BOOK_PATH.RIYADH_DISTRICT);

  // One ride at a time, and the last ride must be rated first.
  const [active, toRate] = await Promise.all([getActiveRide(user.id), unratedRide(user.id)]);
  if (active) redirect(`/ride/${active.id}`);
  if (toRate?.driver) redirect("/ride");

  let init: BookingInit | null = null;
  let query = "";
  if (typeof sp.rebook === "string") {
    init = await getRebookInit(user.id, sp.rebook);
    query = `?rebook=${encodeURIComponent(sp.rebook)}`;
  } else if (typeof sp.pin === "string" && typeof sp.from === "string") {
    // pickup pinned on the home map; the pin page is always a book-ahead trip
    init = await getPinInit(sp.from, sp.pin);
  } else if (typeof sp.to === "string") {
    init = await getDestinationInit(sp.to);
    query = `?to=${encodeURIComponent(sp.to)}`;
  }
  if (init?.tripType && init.tripType !== tripType) redirect(BOOK_PATH[init.tripType] + query);

  const cfg = await getBookingConfig(user);
  return { cfg, init: { ...(init ?? {}), tripType } satisfies BookingInit };
}
