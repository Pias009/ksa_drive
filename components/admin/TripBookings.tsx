import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Card, EmptyState, StatusPill } from "@/components/ui";
import { RIDE_STATUS_LABEL, RIDE_STATUS_TONE, tripSize } from "@/lib/constants";
import { db } from "@/lib/db";
import { cn, fmtDateTime, ksaStartOfDay, nowMs, sar, timeAgo } from "@/lib/utils";

function until(ms: number) {
  const m = Math.round(ms / 60000);
  if (m < 0) return `${-m} min late`;
  if (m < 60) return `in ${m} min`;
  if (m < 1440) return `in ${Math.floor(m / 60)}h ${m % 60}m`;
  return `in ${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
}

/**
 * Bookings of one trip type for its admin page (Inside Riyadh, City to city): counts, then pending → assigned →
 * upcoming → on trip → recent. Open a booking to assign a chauffeur or change its price (/admin/bookings/[id]).
 */
export async function TripBookings({ where }: { where: Prisma.RideWhereInput }) {
  const include = {
    passenger: { select: { name: true, phone: true } },
    driver: { select: { name: true } },
    category: { select: { name: true } },
    stops: { include: { place: true }, orderBy: { order: "asc" as const } },
  };
  const monthStart = new Date(ksaStartOfDay());
  monthStart.setDate(1);
  const [pending, assigned, upcoming, live, recent, today, month] = await Promise.all([
    db.ride.findMany({ where: { ...where, status: "OPEN" }, include, orderBy: { scheduledAt: "asc" } }),
    db.ride.findMany({ where: { ...where, status: "ASSIGNED" }, include, orderBy: { scheduledAt: "asc" } }),
    db.ride.findMany({ where: { ...where, status: "ACCEPTED" }, include, orderBy: { scheduledAt: "asc" }, take: 50 }),
    db.ride.findMany({ where: { ...where, status: { in: ["DRIVER_ARRIVED", "STARTED"] } }, include, orderBy: { scheduledAt: "asc" } }),
    db.ride.findMany({ where: { ...where, status: { in: ["COMPLETED", "CANCELLED", "EXPIRED"] } }, include, orderBy: { scheduledAt: "desc" }, take: 20 }),
    db.ride.count({ where: { ...where, createdAt: { gte: new Date(ksaStartOfDay()) } } }),
    db.ride.aggregate({ where: { ...where, status: "COMPLETED", completedAt: { gte: monthStart } }, _sum: { finalFare: true }, _count: true }),
  ]);
  const now = nowMs();

  type Row = (typeof pending)[number];
  const row = (r: Row, action?: React.ReactNode) => {
    const left = (r.scheduledAt?.getTime() ?? now) - now;
    const open = ["OPEN", "ASSIGNED", "ACCEPTED"].includes(r.status);
    const urgent = r.status === "OPEN" && left < 60 * 60_000;
    const from = r.stops[0]?.place.nameEn;
    const to = r.stops.at(-1)?.place.nameEn;
    return (
      <li key={r.id}>
        <Link
          href={open ? `/admin/bookings/${r.id}` : `/admin/rides/${r.id}`}
          className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-white px-4 py-3 ring-1 transition hover:ring-brand-300", urgent ? "ring-rose-300" : "ring-line")}
        >
          <div className={cn("w-28 shrink-0 rounded-xl px-2.5 py-1.5 text-center", urgent ? "bg-rose-50 text-rose-800" : "bg-brand-50 text-brand-800")}>
            <p className="text-xs">{fmtDateTime(r.scheduledAt)}</p>
            <p className="text-sm font-semibold">{open ? until(left) : RIDE_STATUS_LABEL[r.status]}</p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">
              {from} → {to}
              {r.stops.length > 2 ? <span className="text-muted"> · {r.stops.length - 2} stop(s)</span> : null}
            </p>
            <p className="text-xs text-muted">
              {tripSize(r)} · {r.category?.name ?? "Any car"} · {r.passenger.name}
              {r.passenger.phone ? ` · ${r.passenger.phone}` : ""} · booked {timeAgo(r.createdAt)}
              {r.driver ? ` · chauffeur ${r.driver.name}` : ""}
            </p>
          </div>
          <span className="font-semibold">{sar(r.finalFare ?? r.offeredFare)}</span>
          {action ?? <StatusPill status={r.status} label={RIDE_STATUS_LABEL[r.status]} tone={RIDE_STATUS_TONE[r.status]} />}
        </Link>
      </li>
    );
  };

  const section = (title: string, rides: Row[], tone: string, empty: string) => (
    <section>
      <h2 className="mb-2 flex items-center gap-2 font-semibold">
        {title} <span className={cn("rounded-full px-2 text-sm", tone)}>{rides.length}</span>
      </h2>
      {rides.length === 0 ? <p className="text-sm text-muted">{empty}</p> : <ul className="space-y-2">{rides.map((r) => row(r))}</ul>}
    </section>
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Waiting to assign" value={String(pending.length)} tone={pending.length ? "text-amber-600" : undefined} />
        <Stat label="Upcoming & on trip" value={String(assigned.length + upcoming.length + live.length)} />
        <Stat label="Booked today" value={String(today)} />
        <Stat label="Completed this month" value={`${month._count} · ${sar(Math.round(month._sum.finalFare ?? 0))}`} />
      </div>
      <section>
        <h2 className="mb-2 flex items-center gap-2 font-semibold">
          Pending · waiting for you to assign <span className="rounded-full bg-amber-100 px-2 text-sm text-amber-900">{pending.length}</span>
        </h2>
        {pending.length === 0 ? (
          <EmptyState title="No bookings waiting" />
        ) : (
          <ul className="space-y-2">{pending.map((r) => row(r, <span className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white">Assign chauffeur →</span>))}</ul>
        )}
      </section>
      {section("Assigned · waiting for chauffeur to accept", assigned, "bg-violet-100 text-violet-900", "None.")}
      {section("Upcoming · chauffeur confirmed", upcoming, "bg-sky-100 text-sky-900", "None.")}
      {section("On trip now", live, "bg-emerald-100 text-emerald-900", "None.")}
      {section("Recent · finished or cancelled", recent, "bg-stone-100 text-stone-700", "No finished trips yet.")}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className={cn("mt-1 text-xl font-semibold tabular-nums", tone)}>{value}</p>
    </Card>
  );
}

/** City to city trips: priced as intercity when booked (the stops are in more than one city). */
export const INTERCITY_WHERE: Prisma.RideWhereInput = { tripType: "STANDARD", fareBreakdown: { contains: '"kind":"intercity"' } };
export const RIYADH_WHERE: Prisma.RideWhereInput = { tripType: "RIYADH_DISTRICT" };
