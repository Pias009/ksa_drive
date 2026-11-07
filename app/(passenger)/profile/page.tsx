import { ProfileForms } from "@/components/ProfileForms";
import { Card, PageTitle, Stars } from "@/components/ui";
import { requirePassenger } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata = { title: "Profile" };

export default async function PassengerProfile() {
  const user = await requirePassenger();
  const [cities, trips] = await Promise.all([
    db.city.findMany({ where: { enabled: true }, orderBy: { nameEn: "asc" } }),
    db.ride.count({ where: { passengerId: user.id, status: "COMPLETED" } }),
  ]);
  return (
    <div className="max-w-2xl space-y-4">
      <PageTitle title="Profile" />
      <Card className="flex items-center justify-between p-5">
        <div>
          <p className="font-semibold">{user.name}</p>
          <p className="text-sm text-muted">{trips} completed trips</p>
        </div>
        <Stars value={user.avgRating} count={user.ratingCount} />
      </Card>
      <ProfileForms user={{ name: user.name, phone: user.phone ?? "", cityId: user.cityId ?? "", email: user.email, hasPassword: Boolean(user.passwordHash) }} cities={cities} />
    </div>
  );
}
