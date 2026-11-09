import { RateGate } from "@/components/passenger/RateGate";
import { RiderHome } from "@/components/passenger/RiderHome";
import type { BookingInit } from "@/components/passenger/BookingFlow";
import type { PlaceValue } from "@/components/PlaceInput";
import { requirePassenger } from "@/lib/auth";
import { RIDE_STATUS_LABEL } from "@/lib/constants";
import { db } from "@/lib/db";
import { unratedRide } from "@/lib/ride-rules";
import { getRiyadh, getRiyadhDistricts } from "@/lib/riyadh";
import { getSettings } from "@/lib/settings";
import { fmtDateTime, parseJSON } from "@/lib/utils";

export const metadata = { title: "Home" };

type PlaceRow = { id: string; nameEn: string; nameAr: string | null; kind: string; cityId: string; lat: number; lng: number; city: { nameEn: string } };
const toValue = (p: PlaceRow): PlaceValue => ({ id: p.id, nameEn: p.nameEn, nameAr: p.nameAr, kind: p.kind, cityId: p.cityId, cityName: p.city.nameEn, lat: p.lat, lng: p.lng });

export default async function RidePage({ searchParams }: PageProps<"/ride">) {
  const user = await requirePassenger();
  const sp = await searchParams;

  const toRate = await unratedRide(user.id);
  if (toRate?.driver) {
    return (
      <div className="py-4">
        <RateGate
          ride={{
            id: toRate.id,
            route: `${toRate.stops[0]?.place.nameEn} → ${toRate.stops[toRate.stops.length - 1]?.place.nameEn}`,
            fare: toRate.finalFare,
            when: fmtDateTime(toRate.completedAt),
            driver: { name: toRate.driver.name, photo: toRate.driver.photo },
          }}
        />
      </div>
    );
  }

  const [active, categories, services, saved, settings, districts, riyadh, recentStops] = await Promise.all([
    db.ride.findFirst({
      where: { passengerId: user.id, status: { in: ["OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"] } },
      include: { stops: { include: { place: true }, orderBy: { order: "asc" } } },
      orderBy: { createdAt: "desc" },
    }),
    db.carCategory.findMany({ where: { enabled: true }, orderBy: { sort: "asc" } }),
    db.service.findMany({ where: { enabled: true, key: { not: "women_only" } } }),
    db.savedPlace.findMany({ where: { userId: user.id }, include: { place: { include: { city: true } } } }),
    getSettings(),
    getRiyadhDistricts(),
    getRiyadh(),
    db.rideStop.findMany({
      where: { ride: { passengerId: user.id } },
      include: { place: { include: { city: true } } },
      orderBy: { ride: { createdAt: "desc" } },
      take: 40,
    }),
  ]);

  // Recent places: saved places first, then places from past trips (no duplicates).
  const seen = new Set<string>();
  const recent: PlaceValue[] = [];
  for (const p of [...saved.map((s) => s.place), ...recentStops.map((s) => s.place)]) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    recent.push(toValue(p));
  }

  let prefill: BookingInit | null = null;
  if (typeof sp.rebook === "string") {
    const r = await db.ride.findFirst({
      where: { id: sp.rebook, passengerId: user.id },
      include: { stops: { include: { place: { include: { city: true } } }, orderBy: { order: "asc" } } },
    });
    if (r) {
      prefill = {
        tripType: r.tripType === "RIYADH_DISTRICT" ? "RIYADH_DISTRICT" : "STANDARD",
        places: r.stops.map((s) => toValue(s.place)),
        breaks: r.stops.map((s) => s.breakMinutes),
        seats: r.seats,
        categoryId: r.categoryId,
        acRequired: r.acRequired,
        womenOnly: r.womenOnly,
        services: parseJSON<string[]>(r.services, []),
      };
    }
  }

  return (
    <RiderHome
      firstName={user.name.split(" ")[0]}
      prefill={prefill}
      active={
        active
          ? {
              id: active.id,
              status: active.status,
              label: RIDE_STATUS_LABEL[active.status],
              scheduledAt: active.scheduledAt?.toISOString() ?? null,
              from: active.stops[0]?.place.nameEn ?? "",
              to: active.stops[active.stops.length - 1]?.place.nameEn ?? "",
            }
          : null
      }
      cfg={{
        cityId: user.cityId,
        riyadhCityId: riyadh?.id ?? null,
        isFemale: user.gender === "FEMALE",
        maxDestinations: settings.maxDestinations,
        minLeadMin: settings.minLeadMin,
        riyadhMinLeadMin: settings.riyadhMinLeadMin,
        districts,
        categories: categories.map((c) => ({ id: c.id, name: c.name, multiplier: c.multiplier })),
        services: services.map((s) => ({ key: s.key, label: s.label })),
        recent,
      }}
    />
  );
}
