import Link from "next/link";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Card, inputCls, PageTitle, StatusPill } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { RIDE_STATUS_LABEL, RIDE_STATUS_TONE, tripSize } from "@/lib/constants";
import { db } from "@/lib/db";
import { sweepStale } from "@/lib/dispatch";
import type { Prisma } from "@prisma/client";
import { fmtDateTime, sar } from "@/lib/utils";

export const metadata = { title: "Rides" };

const STATUSES = ["live", "OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED", "COMPLETED", "CANCELLED", "EXPIRED"];

export default async function AdminRides({ searchParams }: PageProps<"/admin/rides">) {
  await requireAdmin();
  await sweepStale();
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const status = s("status");
  const cityId = s("city");
  const type = s("type");
  const q = s("q").trim();
  const from = s("from");
  const to = s("to");
  const page = Math.max(1, Number(s("page")) || 1);
  const take = 30;

  const where: Prisma.RideWhereInput = {
    ...(status === "live" ? { status: { in: ["OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"] } } : status ? { status: status as Prisma.EnumRideStatusFilter["equals"] } : {}),
    ...(cityId ? { cityId } : {}),
    ...(type === "HOURLY" || type === "RIYADH_DISTRICT" || type === "STANDARD" ? { tripType: type } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to + "T23:59:59") } : {}) } } : {}),
    ...(q
      ? {
          OR: [
            { id: { contains: q, mode: "insensitive" } },
            { passenger: { OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q, mode: "insensitive" } }] } },
            { driver: { OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q, mode: "insensitive" } }] } },
            { stops: { some: { place: { nameEn: { contains: q, mode: "insensitive" } } } } },
          ],
        }
      : {}),
  };

  const [cities, total, rides, agg] = await Promise.all([
    db.city.findMany({ orderBy: { nameEn: "asc" } }),
    db.ride.count({ where }),
    db.ride.findMany({
      where,
      include: { passenger: true, driver: true, city: true, stops: { include: { place: true }, orderBy: { order: "asc" } }, _count: { select: { assignments: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * take,
      take,
    }),
    db.ride.aggregate({ where: { ...where, status: "COMPLETED" }, _sum: { finalFare: true, commission: true } }),
  ]);
  const qs = (patch: Record<string, string | number>) => {
    const p = new URLSearchParams({ status, city: cityId, type, q, from, to, page: String(page), ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, String(v)])) });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `?${p}`;
  };

  return (
    <div>
      <LiveRefresh seconds={10} />
      <PageTitle
        title="Rides"
        sub={`${total} rides · completed fares ${sar(Math.round(agg._sum.finalFare ?? 0))} · commission ${sar(Math.round(agg._sum.commission ?? 0))}`}
        action={<a href={`/api/admin/export/rides${qs({ page: "" })}`} download className="text-sm font-medium text-brand-700 hover:underline">Export CSV</a>}
      />
      <form className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
        <input name="q" defaultValue={q} placeholder="Search name, phone, place, ride ID" className={`${inputCls} lg:col-span-2`} />
        <select name="status" defaultValue={status} className={inputCls}>
          <option value="">All statuses</option>
          {STATUSES.map((x) => <option key={x} value={x}>{x === "live" ? "Live (all active)" : RIDE_STATUS_LABEL[x]}</option>)}
        </select>
        <select name="type" defaultValue={type} className={inputCls} aria-label="Trip type">
          <option value="">All trip types</option>
          <option value="RIYADH_DISTRICT">Inside Riyadh</option>
          <option value="HOURLY">Hourly</option>
          <option value="STANDARD">City to city / other</option>
        </select>
        <select name="city" defaultValue={cityId} className={inputCls}>
          <option value="">All cities</option>
          {cities.map((c) => <option key={c.id} value={c.id}>{c.nameEn}</option>)}
        </select>
        <input type="date" name="from" defaultValue={from} className={inputCls} aria-label="From date" />
        <div className="flex gap-2">
          <input type="date" name="to" defaultValue={to} className={inputCls} aria-label="To date" />
          <button className="rounded-xl bg-brand-600 px-4 text-sm font-medium text-white">Filter</button>
        </div>
      </form>

      <Card className="overflow-x-auto">
        <table className="w-full sm:min-w-[900px] text-sm stack-sm">
          <thead className="bg-cream text-left text-xs text-muted">
            <tr><th className="px-4 py-2.5">Pickup</th><th className="px-4">Route</th><th className="px-4">Passenger</th><th className="px-4">Chauffeur</th><th className="px-4 text-right">Fare</th><th className="px-4 text-center">Assignments</th><th className="px-4">Status</th></tr>
          </thead>
          <tbody>
            {rides.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-muted">No rides match.</td></tr>}
            {rides.map((r) => (
              <tr key={r.id} className="border-t border-line hover:bg-cream/60">
                <td data-label="" className="px-4 py-2.5 text-xs text-muted"><Link href={`/admin/rides/${r.id}`} className="hover:underline">{fmtDateTime(r.scheduledAt ?? r.createdAt)}</Link><br />{r.city.nameEn}</td>
                <td data-label="Route" className="max-w-72 px-4 py-2.5">
                  <Link href={`/admin/rides/${r.id}`} className="font-medium hover:underline">
                    {r.tripType === "HOURLY" ? `${r.stops[0]?.place.nameEn} · ${Math.round(r.minutes / 60)} hours` : `${r.stops[0]?.place.nameEn} → ${r.stops[r.stops.length - 1]?.place.nameEn}`}
                  </Link>
                  <p className="text-xs text-muted">{r.tripType === "HOURLY" ? `Hourly · ${tripSize(r)}` : `${r.tripType === "RIYADH_DISTRICT" ? "Inside Riyadh · " : ""}${r.km} km`}{r.tripType !== "HOURLY" && r.stops.length > 2 ? ` · ${r.stops.length - 2} stop(s)` : ""}{r.tripType !== "HOURLY" && r.breakMinutes ? ` · ${r.breakMinutes}m breaks` : ""}{r.scheduledAt ? " · scheduled" : ""}</p>
                </td>
                <td data-label="Passenger" className="px-4 py-2.5"><Link href={`/admin/users/${r.passengerId}`} className="hover:underline">{r.passenger.name}</Link></td>
                <td data-label="Chauffeur" className="px-4 py-2.5">{r.driver ? <Link href={`/admin/users/${r.driverId}`} className="hover:underline">{r.driver.name}</Link> : <span className="text-muted">—</span>}</td>
                <td data-label="Fare" className="px-4 py-2.5 text-right">{sar(r.finalFare ?? r.offeredFare)}<p className="text-[11px] text-muted">{sar(r.minFare)}–{sar(r.maxFare)}</p></td>
                <td data-label="Assignments" className="px-4 py-2.5 text-center">{r._count.assignments}</td>
                <td data-label="Status" className="px-4 py-2.5"><StatusPill status={r.status} label={RIDE_STATUS_LABEL[r.status]} tone={RIDE_STATUS_TONE[r.status]} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {total > take && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="text-muted">Page {page} of {Math.ceil(total / take)}</span>
          <div className="flex gap-2">
            {page > 1 && <Link href={qs({ page: page - 1 })} className="rounded-lg bg-white px-3 py-1.5 ring-1 ring-line">← Prev</Link>}
            {page * take < total && <Link href={qs({ page: page + 1 })} className="rounded-lg bg-white px-3 py-1.5 ring-1 ring-line">Next →</Link>}
          </div>
        </div>
      )}
    </div>
  );
}
