import { RideTable } from "@/components/RideTable";
import { PageTitle } from "@/components/ui";
import { requireDriver } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata = { title: "My trips" };

export default async function DriverHistory() {
  const user = await requireDriver();
  const rides = await db.ride.findMany({
    where: { driverId: user.id },
    include: { stops: { include: { place: true }, orderBy: { order: "asc" } }, passenger: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return (
    <div className="max-w-3xl">
      <PageTitle title="My trips" sub={`${rides.length} trips · rating ${user.ratingCount ? `★ ${user.avgRating.toFixed(1)} (${user.ratingCount})` : "no ratings yet"}`} />
      <RideTable rides={rides.map((r) => ({ ...r, other: r.passenger.name }))} hrefBase="/driver/ride" otherLabel="Passenger" />
    </div>
  );
}
