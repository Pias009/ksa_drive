import Link from "next/link";
import { BarChart, HBarList } from "@/components/charts";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Card, PageTitle, StatusPill } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { RIDE_STATUS_LABEL, RIDE_STATUS_TONE } from "@/lib/constants";
import { db } from "@/lib/db";
import { sweepStale } from "@/lib/dispatch";
import { ksaStartOfDay, nowMs, sar, timeAgo } from "@/lib/utils";
import { Icon } from "@/components/icons";

export const metadata = { title: "Admin dashboard" };

const dayKey = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);

export default async function AdminDashboard() {
  await requireAdmin();
  await sweepStale();
  const now = nowMs();
  const todayStart = ksaStartOfDay(now);
  const since14 = new Date(now - 14 * 86400_000);

  const [passengers, drivers, pending, online, onTrip, openReq, live, todayRides, completedToday, recent14, cityGroups, cities, topPlaces, latest, pendingPlaces] = await Promise.all([
    db.user.count({ where: { role: "PASSENGER" } }),
    db.user.count({ where: { role: "DRIVER" } }),
    db.driverProfile.count({ where: { verification: "PENDING" } }),
    db.driverProfile.count({ where: { availability: "ONLINE" } }),
    db.driverProfile.count({ where: { availability: "ON_TRIP" } }),
    db.ride.count({ where: { status: "OPEN" } }),
    db.ride.count({ where: { status: { in: ["ACCEPTED", "DRIVER_ARRIVED", "STARTED"] } } }),
    db.ride.count({ where: { createdAt: { gte: todayStart } } }),
    db.ride.findMany({ where: { status: "COMPLETED", completedAt: { gte: todayStart } }, select: { finalFare: true, commission: true } }),
    db.ride.findMany({ where: { createdAt: { gte: since14 } }, select: { createdAt: true, status: true } }),
    db.ride.groupBy({ by: ["cityId"], _count: true }),
    db.city.findMany(),
    db.place.findMany({ orderBy: { usageCount: "desc" }, take: 8, include: { city: true } }),
    db.ride.findMany({ orderBy: { createdAt: "desc" }, take: 8, include: { passenger: true, driver: true, stops: { include: { place: true }, orderBy: { order: "asc" } } } }),
    db.place.count({ where: { status: "PENDING" } }),
  ]);

  const gross = completedToday.reduce((a, r) => a + (r.finalFare ?? 0), 0);
  const commission = completedToday.reduce((a, r) => a + r.commission, 0);
  const days = new Map<string, number>();
  for (let i = 13; i >= 0; i--) days.set(dayKey(new Date(now - i * 86400_000)), 0);
  for (const r of recent14) {
    const k = dayKey(r.createdAt);
    if (days.has(k)) days.set(k, (days.get(k) ?? 0) + 1);
  }

  const kpis: [string, string | number, string?, string?][] = [
    ["Passengers", passengers, undefined, "/admin/users?role=PASSENGER"],
    ["Chauffeurs", drivers, undefined, "/admin/users?role=DRIVER"],
    ["Pending verification", pending, pending ? "text-amber-600" : undefined, "/admin/verification"],
    ["Active chauffeurs now", `${online} + ${onTrip} on trip`, "text-emerald-700", "/admin/active-drivers"],
    ["Waiting for chauffeur", openReq, openReq ? "text-amber-600" : undefined, "/admin/bookings"],
    ["Rides in progress", live, undefined, "/admin/rides?status=live"],
    ["Rides today", todayRides, undefined, "/admin/rides"],
    ["Completed today", completedToday.length, undefined, "/admin/rides?status=COMPLETED"],
    ["Gross fares today", sar(Math.round(gross))],
    ["Commission today", sar(Math.round(commission))],
  ];

  return (
    <div className="space-y-6">
      <LiveRefresh seconds={10} />
      <PageTitle title="Dashboard" sub="Live overview: refreshes every 10 seconds." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {kpis.map(([label, value, tone, href]) => {
          const inner = (
            <Card className="h-full px-4 py-3 transition hover:ring-brand-300">
              <p className="text-xs text-muted">{label}</p>
              <p className={`mt-1 text-xl font-semibold ${tone ?? "text-ink"}`}>{value}</p>
            </Card>
          );
          return href ? <Link key={label} href={href}>{inner}</Link> : <div key={label}>{inner}</div>;
        })}
      </div>

      {(openReq > 0 || pending > 0 || pendingPlaces > 0) && (
        <div className="flex flex-wrap gap-3">
          {openReq > 0 && <Link href="/admin/bookings" className="flex items-center gap-2 rounded-xl bg-rose-100 px-4 py-2 text-sm font-semibold text-rose-900"><Icon name="clipboard" size={16} className="shrink-0" /> {openReq} booking{openReq > 1 ? "s" : ""} waiting for a chauffeur: assign now →</Link>}
          {pending > 0 && <Link href="/admin/verification" className="flex items-center gap-2 rounded-xl bg-amber-100 px-4 py-2 text-sm font-medium text-amber-900"><Icon name="alert" size={16} className="shrink-0" /> {pending} chauffeur{pending > 1 ? "s" : ""} waiting for verification →</Link>}
          {pendingPlaces > 0 && <Link href="/admin/places?status=PENDING" className="flex items-center gap-2 rounded-xl bg-sand-light px-4 py-2 text-sm font-medium text-brand-800 ring-1 ring-sand"><Icon name="pin" size={16} className="shrink-0" /> {pendingPlaces} new place name{pendingPlaces > 1 ? "s" : ""} to review →</Link>}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-2">
          <p className="mb-3 text-sm font-semibold">Bookings, last 14 days</p>
          <BarChart data={[...days.entries()].map(([k, v]) => ({ label: k.slice(8), value: v }))} />
        </Card>
        <Card className="p-4">
          <p className="mb-3 text-sm font-semibold">Rides by city</p>
          <HBarList data={cityGroups.map((g) => ({ label: cities.find((c) => c.id === g.cityId)?.nameEn ?? "?", value: g._count })).sort((a, b) => b.value - a.value).slice(0, 6)} />
          {cityGroups.length === 0 && <p className="text-sm text-muted">No rides yet.</p>}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between px-4 py-3">
            <p className="text-sm font-semibold">Latest rides</p>
            <Link href="/admin/rides" className="text-xs text-brand-700 hover:underline">All rides →</Link>
          </div>
          <ul className="divide-y divide-line">
            {latest.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">No rides yet.</li>}
            {latest.map((r) => (
              <li key={r.id}>
                <Link href={`/admin/rides/${r.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-cream">
                  <span className="min-w-0 flex-1 truncate text-sm">
                    <b>{r.stops[0]?.place.nameEn}</b> → {r.stops[r.stops.length - 1]?.place.nameEn}
                    <span className="text-muted"> · {r.passenger.name}{r.driver ? ` / ${r.driver.name}` : ""}</span>
                  </span>
                  <span className="text-xs text-muted">{timeAgo(r.createdAt)}</span>
                  <span className="text-sm font-medium">{sar(r.finalFare ?? r.offeredFare)}</span>
                  <StatusPill status={r.status} label={RIDE_STATUS_LABEL[r.status]} tone={RIDE_STATUS_TONE[r.status]} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-semibold">Most used places</p>
            <Link href="/admin/places" className="text-xs text-brand-700 hover:underline">Manage →</Link>
          </div>
          <HBarList data={topPlaces.map((p) => ({ label: `${p.nameEn} · ${p.city.nameEn}`, value: p.usageCount }))} color="#E0B85C" />
        </Card>
      </div>
    </div>
  );
}
