import Link from "next/link";
import { ActionButton } from "@/components/admin/ActionButton";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Avatar, Card, EmptyState, PageTitle } from "@/components/ui";
import { forceOffline } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { sweepStale } from "@/lib/dispatch";
import { cn, timeAgo } from "@/lib/utils";
import { Icon } from "@/components/icons";

export const metadata = { title: "Active chauffeurs" };

export default async function ActiveDrivers({ searchParams }: PageProps<"/admin/active-drivers">) {
  await requireAdmin();
  await sweepStale(true);
  const sp = await searchParams;
  const cityId = typeof sp.city === "string" ? sp.city : "";
  const [cities, drivers] = await Promise.all([
    db.city.findMany({ where: { enabled: true }, orderBy: { nameEn: "asc" } }),
    db.driverProfile.findMany({
      where: { availability: { in: ["ONLINE", "ON_TRIP"] }, ...(cityId ? { user: { cityId } } : {}) },
      include: {
        user: { include: { city: true, ridesAsDriver: { where: { status: { in: ["ACCEPTED", "DRIVER_ARRIVED", "STARTED"] } }, select: { id: true, status: true } } } },
        currentPlace: true,
        category: true,
        routes: { where: { active: true }, include: { points: { include: { place: true }, orderBy: { order: "asc" } } } },
      },
      orderBy: { lastSeenAt: { sort: "desc", nulls: "last" } },
    }),
  ]);

  return (
    <div>
      <LiveRefresh seconds={8} />
      <PageTitle title="Active chauffeurs" sub="Chauffeurs currently online or on a trip. Area is what the chauffeur selected when going active; see Live map for phone positions." />
      <div className="mb-4 flex flex-wrap gap-2">
        <Link href="?" className={cn("rounded-full px-3 py-1.5 text-sm ring-1", !cityId ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line")}>All cities</Link>
        {cities.map((c) => (
          <Link key={c.id} href={`?city=${c.id}`} className={cn("rounded-full px-3 py-1.5 text-sm ring-1", cityId === c.id ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line")}>{c.nameEn}</Link>
        ))}
      </div>
      {drivers.length === 0 ? (
        <EmptyState title="No active chauffeurs right now" icon={<Icon name="route" size={30} />} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full sm:min-w-[760px] text-sm stack-sm">
            <thead className="bg-cream text-left text-xs text-muted">
              <tr><th className="px-4 py-2.5">Chauffeur</th><th className="px-4">Status</th><th className="px-4">Area now</th><th className="px-4">Car</th><th className="px-4">Routes</th><th className="px-4">Last seen</th><th className="px-4" /></tr>
            </thead>
            <tbody>
              {drivers.map((d) => {
                const ride = d.user.ridesAsDriver[0];
                return (
                  <tr key={d.id} className="border-t border-line align-top">
                    <td data-label="" className="px-4 py-3">
                      <Link href={`/admin/verification/${d.id}`} className="flex items-center gap-2 hover:underline">
                        <Avatar name={d.user.name} src={d.user.photo} size={32} />
                        <span><span className="block font-medium">{d.user.name}</span><span className="text-xs text-muted">{d.user.city?.nameEn} · {d.user.phone}</span></span>
                      </Link>
                    </td>
                    <td data-label="Status" className="px-4 py-3">
                      <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold", d.availability === "ONLINE" ? "bg-emerald-100 text-emerald-800" : "bg-sky-100 text-sky-800")}>
                        <span className={cn("size-1.5 rounded-full", d.availability === "ONLINE" ? "bg-emerald-500" : "bg-sky-500")} />
                        {d.availability === "ONLINE" ? "Active" : "On trip"}
                      </span>
                      {ride && <Link href={`/admin/rides/${ride.id}`} className="mt-1 block text-xs text-brand-700 underline">View ride</Link>}
                    </td>
                    <td data-label="Area now" className="px-4 py-3">{d.currentPlace?.nameEn ?? "—"}</td>
                    <td data-label="Car" className="px-4 py-3 text-xs">{d.carMake} {d.carModel}<br /><span className="font-mono">{d.plateNumber}</span> · {d.category?.name}</td>
                    <td data-label="Routes" className="max-w-56 px-4 py-3 text-xs text-muted">{d.routes.map((r) => r.points.map((p) => p.place.nameEn).join(" → ")).join(" | ") || (d.acceptAnywhere ? "Anywhere in city" : "—")}</td>
                    <td data-label="Last seen" className="px-4 py-3 text-xs text-muted">{d.lastSeenAt ? timeAgo(d.lastSeenAt) : "—"}</td>
                    <td data-label="" className="px-4 py-3">{d.availability === "ONLINE" && <ActionButton action={forceOffline.bind(null, d.id)} variant="ghost" confirm="Set offline?">Set offline</ActionButton>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
