import { SavedPlaces } from "@/components/passenger/SavedPlaces";
import { PageTitle } from "@/components/ui";
import { requirePassenger } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata = { title: "Saved places" };

export default async function PlacesPage() {
  const user = await requirePassenger();
  const saved = await db.savedPlace.findMany({ where: { userId: user.id }, include: { place: { include: { city: true } } }, orderBy: { label: "asc" } });
  const recent = await db.rideStop.findMany({
    where: { ride: { passengerId: user.id } },
    include: { place: { include: { city: true } } },
    orderBy: { ride: { createdAt: "desc" } },
    take: 30,
  });
  const seen = new Set<string>();
  const recentPlaces = recent.filter((s) => (seen.has(s.placeId) ? false : (seen.add(s.placeId), true))).slice(0, 8);
  return (
    <div className="max-w-2xl">
      <PageTitle title="Saved places" sub="Quick-pick these when you book a ride." />
      <SavedPlaces
        cityId={user.cityId}
        saved={saved.map((s) => ({ id: s.id, label: s.label, name: s.place.nameEn, city: s.place.city.nameEn }))}
        recent={recentPlaces.map((s) => ({ id: s.place.id, nameEn: s.place.nameEn, cityName: s.place.city.nameEn }))}
      />
    </div>
  );
}
