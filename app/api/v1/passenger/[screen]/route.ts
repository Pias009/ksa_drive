import { redirect } from "next/navigation";
import type { TripType } from "@/components/passenger/BookingFlow";
import { requirePassenger } from "@/lib/auth";
import { getActiveRide, getRecentPlaces } from "@/lib/booking";
import { loadBookingPage } from "@/lib/booking-page";
import { RIDE_STATUS_LABEL } from "@/lib/constants";
import { db } from "@/lib/db";
import { json, rideRow, run } from "@/lib/mobile-api";
import { unratedRide } from "@/lib/ride-rules";
import { getSettings } from "@/lib/settings";

// GET /api/v1/passenger/<screen> — the data each passenger page of the website loads, as JSON for the app.

/** Same as the website's passenger layout: logged-in customer with a phone number. */
async function passenger() {
  const user = await requirePassenger();
  if (!user.phone) redirect("/onboarding");
  return user;
}

const SCREENS: Record<string, (sp: URLSearchParams) => Promise<unknown>> = {
  /** /ride — home: rate the last ride first, else the map, "Where to?", active ride and recent places. */
  async home() {
    const user = await passenger();
    const toRate = await unratedRide(user.id);
    if (toRate?.driver) {
      return {
        firstName: user.name.split(" ")[0],
        toRate: {
          id: toRate.id,
          route: `${toRate.stops[0]?.place.nameEn} → ${toRate.stops[toRate.stops.length - 1]?.place.nameEn}`,
          fare: toRate.finalFare,
          when: toRate.completedAt,
          driver: { name: toRate.driver.name, photo: toRate.driver.photo },
        },
      };
    }
    const [active, recent, settings] = await Promise.all([getActiveRide(user.id), getRecentPlaces(user.id), getSettings()]);
    return {
      firstName: user.name.split(" ")[0],
      toRate: null,
      minLeadMin: settings.minLeadMin,
      intercityMinLeadMin: settings.intercityMinLeadMin,
      riyadhMinLeadMin: settings.riyadhMinLeadMin,
      hourly: { enabled: settings.hourlyEnabled !== 0, minHours: settings.hourlyMinHours, maxHours: settings.hourlyMaxHours, leadMin: settings.hourlyMinLeadMin },
      recent: recent.slice(0, 8),
      active: active
        ? {
            id: active.id,
            label: RIDE_STATUS_LABEL[active.status],
            scheduledAt: active.scheduledAt?.toISOString() ?? null,
            from: active.stops[0]?.place.nameEn ?? "",
            to: active.stops[active.stops.length - 1]?.place.nameEn ?? "",
          }
        : null,
    };
  },

  /** /ride/book, /ride/book/district, /ride/book/hourly — ?type=STANDARD|RIYADH_DISTRICT|HOURLY plus rebook / pin+from / to. */
  async book(sp) {
    await passenger();
    const t = sp.get("type");
    const type: TripType = t === "RIYADH_DISTRICT" || t === "HOURLY" ? t : "STANDARD";
    const params: Record<string, string> = {};
    for (const k of ["rebook", "pin", "from", "to"]) {
      const v = sp.get(k);
      if (v) params[k] = v;
    }
    return loadBookingPage(params, type);
  },

  /** /ride/history */
  async history() {
    const user = await passenger();
    const rides = await db.ride.findMany({
      where: { passengerId: user.id },
      include: { stops: { include: { place: true }, orderBy: { order: "asc" } }, driver: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return { rides: rides.map((r) => rideRow(r, r.driver?.name ?? null)) };
  },

  /** /ride/places */
  async places() {
    const user = await passenger();
    const saved = await db.savedPlace.findMany({ where: { userId: user.id }, include: { place: { include: { city: true } } }, orderBy: { label: "asc" } });
    const recent = await db.rideStop.findMany({
      where: { ride: { passengerId: user.id } },
      include: { place: { include: { city: true } } },
      orderBy: { ride: { createdAt: "desc" } },
      take: 30,
    });
    const seen = new Set<string>();
    const recentPlaces = recent.filter((s) => (seen.has(s.placeId) ? false : (seen.add(s.placeId), true))).slice(0, 8);
    return {
      cityId: user.cityId,
      saved: saved.map((s) => ({ id: s.id, label: s.label, name: s.place.nameEn, city: s.place.city.nameEn })),
      recent: recentPlaces.map((s) => ({ id: s.place.id, nameEn: s.place.nameEn, cityName: s.place.city.nameEn })),
    };
  },

  /** /profile */
  async profile() {
    const user = await passenger();
    const [cities, trips] = await Promise.all([
      db.city.findMany({ where: { enabled: true }, orderBy: { nameEn: "asc" }, select: { id: true, nameEn: true } }),
      db.ride.count({ where: { passengerId: user.id, status: "COMPLETED" } }),
    ]);
    return {
      user: { name: user.name, phone: user.phone ?? "", cityId: user.cityId ?? "", email: user.email, hasPassword: Boolean(user.passwordHash), avgRating: user.avgRating, ratingCount: user.ratingCount },
      cities,
      trips,
    };
  },
};

export async function GET(request: Request, ctx: RouteContext<"/api/v1/passenger/[screen]">) {
  const { screen } = await ctx.params;
  const load = Object.hasOwn(SCREENS, screen) ? SCREENS[screen] : null;
  if (!load) return json({ error: "Not found." }, 404);
  return run(request, () => load(new URL(request.url).searchParams));
}
