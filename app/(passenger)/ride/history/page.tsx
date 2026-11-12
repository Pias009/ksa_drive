import { RideTable } from "@/components/RideTable";
import { PageTitle } from "@/components/ui";
import { requirePassenger } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata = { title: "My trips" };

export default async function PassengerHistory() {
  const user = await requirePassenger();
  const rides = await db.ride.findMany({
    where: { passengerId: user.id },
    include: { stops: { include: { place: true }, orderBy: { order: "asc" } }, driver: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return (
    <div className="max-w-3xl">
      <PageTitle title="My trips" sub="Open a trip to see details, rate your chauffeur or book it again." />
      <RideTable rides={rides.map((r) => ({ ...r, other: r.driver?.name ?? null }))} hrefBase="/ride" otherLabel="Chauffeur" />
    </div>
  );
}
