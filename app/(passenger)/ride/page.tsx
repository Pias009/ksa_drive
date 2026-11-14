import { redirect } from "next/navigation";
import { RateGate } from "@/components/passenger/RateGate";
import { RiderHome } from "@/components/passenger/RiderHome";
import { requirePassenger } from "@/lib/auth";
import { getActiveRide, getRecentPlaces } from "@/lib/booking";
import { RIDE_STATUS_LABEL } from "@/lib/constants";
import { unratedRide } from "@/lib/ride-rules";
import { getSettings } from "@/lib/settings";
import { fmtDateTime } from "@/lib/utils";

export const metadata = { title: "Home" };

export default async function RidePage({ searchParams }: PageProps<"/ride">) {
  const user = await requirePassenger();
  const sp = await searchParams;
  // Old "book again" links now live on the booking page.
  if (typeof sp.rebook === "string") redirect(`/ride/book?rebook=${encodeURIComponent(sp.rebook)}`);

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

  const [active, recent, settings] = await Promise.all([getActiveRide(user.id), getRecentPlaces(user.id), getSettings()]);

  return (
    <RiderHome
      firstName={user.name.split(" ")[0]}
      minLeadMin={settings.minLeadMin}
      intercityMinLeadMin={settings.intercityMinLeadMin}
      riyadhMinLeadMin={settings.riyadhMinLeadMin}
      hourly={{ enabled: settings.hourlyEnabled !== 0, minHours: settings.hourlyMinHours, maxHours: settings.hourlyMaxHours, leadMin: settings.hourlyMinLeadMin }}
      recent={recent.slice(0, 8)}
      active={
        active
          ? {
              id: active.id,
              label: RIDE_STATUS_LABEL[active.status],
              scheduledAt: active.scheduledAt?.toISOString() ?? null,
              from: active.stops[0]?.place.nameEn ?? "",
              to: active.stops[active.stops.length - 1]?.place.nameEn ?? "",
            }
          : null
      }
    />
  );
}
