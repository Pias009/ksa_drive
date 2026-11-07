import Link from "next/link";
import { RateGate } from "@/components/passenger/RateGate";
import { TripBuilder, type TripPrefill } from "@/components/passenger/TripBuilder";
import { requirePassenger } from "@/lib/auth";
import { RIDE_STATUS_LABEL } from "@/lib/constants";
import { db } from "@/lib/db";
import { unratedRide } from "@/lib/ride-rules";
import { getRiyadhDistricts } from "@/lib/riyadh";
import { getSettings } from "@/lib/settings";
import { fmtDateTime, parseJSON } from "@/lib/utils";

export const metadata = { title: "Book a ride" };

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

  const [active, categories, services, saved, settings, districts] = await Promise.all([
    db.ride.findFirst({ where: { passengerId: user.id, status: { in: ["OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"] } }, orderBy: { createdAt: "desc" } }),
    db.carCategory.findMany({ where: { enabled: true }, orderBy: { sort: "asc" } }),
    db.service.findMany({ where: { enabled: true, key: { not: "women_only" } } }),
    db.savedPlace.findMany({ where: { userId: user.id }, include: { place: { include: { city: true } } } }),
    getSettings(),
    getRiyadhDistricts(),
  ]);

  let prefill: TripPrefill | null = null;
  if (typeof sp.rebook === "string") {
    const r = await db.ride.findFirst({
      where: { id: sp.rebook, passengerId: user.id },
      include: { stops: { include: { place: { include: { city: true } } }, orderBy: { order: "asc" } } },
    });
    if (r) {
      prefill = {
        tripType: r.tripType === "RIYADH_DISTRICT" ? "RIYADH_DISTRICT" : "STANDARD",
        places: r.stops.map((s) => ({ id: s.place.id, nameEn: s.place.nameEn, nameAr: s.place.nameAr, kind: s.place.kind, cityId: s.place.cityId, cityName: s.place.city.nameEn })),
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
    <div>
      {active && (
        <Link href={`/ride/${active.id}`} className="mb-5 flex items-center gap-3 rounded-2xl bg-brand-600 px-4 py-3 text-white shadow-lg shadow-brand-900/10">
          <span className="relative flex size-3">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sand opacity-75" />
            <span className="relative inline-flex size-3 rounded-full bg-sand" />
          </span>
          <span className="flex-1 text-sm">
            <b>Your booking</b> · {RIDE_STATUS_LABEL[active.status]} · pickup {fmtDateTime(active.scheduledAt)}
          </span>
          <span className="text-sm font-semibold">Open →</span>
        </Link>
      )}
      <h1 className="text-2xl font-semibold tracking-tight">Where to, {user.name.split(" ")[0]}?</h1>
      <p className="mt-0.5 text-sm text-muted">
        Inside Riyadh district to district from {settings.riyadhMinLeadMin} minutes ahead · other trips {settings.minLeadMin >= 60 ? `${settings.minLeadMin / 60} hour` : `${settings.minLeadMin} min`} ahead · up to {settings.maxDestinations} destinations
      </p>
      <div className="mt-5">
        <TripBuilder
          cityId={user.cityId}
          cityName={user.city?.nameEn ?? ""}
          isFemale={user.gender === "FEMALE"}
          maxDestinations={settings.maxDestinations}
          minLeadMin={settings.minLeadMin}
          riyadhMinLeadMin={settings.riyadhMinLeadMin}
          districts={districts}
          categories={categories.map((c) => ({ id: c.id, name: c.name, multiplier: c.multiplier, minSeats: c.minSeats }))}
          services={services.map((s) => ({ key: s.key, label: s.label }))}
          saved={saved.map((s) => ({ label: s.label, place: { id: s.place.id, nameEn: s.place.nameEn, nameAr: s.place.nameAr, kind: s.place.kind, cityId: s.place.cityId, cityName: s.place.city.nameEn } }))}
          prefill={prefill}
          hasActive={Boolean(active)}
        />
      </div>
    </div>
  );
}
