import { DriverMap } from "@/components/map/DriverMap";
import { LiveRefresh } from "@/components/LiveRefresh";
import { PageTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { sweepStale } from "@/lib/dispatch";
import { liveDrivers } from "@/lib/live-drivers";
import { getTimings } from "@/lib/timings-store";

export const metadata = { title: "Live map" };

export default async function LiveMap() {
  await requireAdmin();
  await sweepStale();
  const { mapRefreshSec } = await getTimings();
  return (
    <div>
      {/* the map polls positions itself; this only keeps the menu counts and the offline check going */}
      <LiveRefresh seconds={Math.max(10, mapRefreshSec)} />
      <PageTitle title="Live map" sub="Where active chauffeurs are now. Green is free, blue is on a trip, grey has stopped reporting. Tap a car to follow it with the drone, top or orbit camera. ~ marks an estimate." />
      <DriverMap initial={await liveDrivers()} />
    </div>
  );
}
