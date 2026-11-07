import { DriverDashboard } from "@/components/driver/DriverDashboard";
import { Card } from "@/components/ui";
import { requireDriver } from "@/lib/auth";
import { db } from "@/lib/db";
import { ksaStartOfDay, nowMs, sar } from "@/lib/utils";

export const metadata = { title: "Drive" };

export default async function DriverHome() {
  const user = await requireDriver();
  const p = user.driver!;
  const since = ksaStartOfDay(nowMs());
  const [today, routes] = await Promise.all([
    db.ride.findMany({ where: { driverId: user.id, status: "COMPLETED", completedAt: { gte: since } }, select: { finalFare: true, vat: true, commission: true } }),
    db.driverRoute.findMany({ where: { driverId: p.id, active: true }, include: { points: { include: { place: true }, orderBy: { order: "asc" } } } }),
  ]);
  const earned = today.reduce((a, r) => a + (r.finalFare ?? 0) - r.vat - r.commission, 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Today's trips" value={String(today.length)} />
        <Stat label="Today's earnings" value={sar(Math.round(earned))} />
        <Stat label="Rating" value={user.ratingCount ? `★ ${user.avgRating.toFixed(1)}` : "New"} />
      </div>
      <DriverDashboard
        name={user.name.split(" ")[0]}
        cityId={user.cityId}
        initialArea={p.currentPlace ? { id: p.currentPlace.id, nameEn: p.currentPlace.nameEn } : null}
        routes={routes.map((r) => r.points.map((x) => x.place.nameEn).join(" → "))}
        car={`${p.carMake ?? ""} ${p.carModel ?? ""} · ${p.plateNumber ?? ""}`}
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 text-lg font-semibold text-ink">{value}</p>
    </Card>
  );
}
