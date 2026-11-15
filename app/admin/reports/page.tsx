import Link from "next/link";
import { ResolveReport } from "@/components/admin/ResolveReport";
import { Card, EmptyState, PageTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { cn, fmtDateTime } from "@/lib/utils";
import { Icon } from "@/components/icons";

export const metadata = { title: "Reports" };

export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  await requireAdmin();
  const sp = await searchParams;
  const status = sp.status === "RESOLVED" ? "RESOLVED" : "OPEN";
  const [reports, lowRated] = await Promise.all([
    db.report.findMany({ where: { status }, include: { reporter: true, againstUser: true, ride: { include: { stops: { include: { place: true }, orderBy: { order: "asc" } } } } }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.user.findMany({ where: { ratingCount: { gte: 3 }, avgRating: { lt: 3.5 } }, orderBy: { avgRating: "asc" }, take: 20 }),
  ]);
  return (
    <div className="space-y-5">
      <PageTitle title="Reports & safety" sub="Complaints from passengers and chauffeurs, and low-rated accounts." />
      <div className="flex gap-2">
        {(["OPEN", "RESOLVED"] as const).map((s) => (
          <Link key={s} href={`?status=${s}`} className={cn("rounded-full px-3 py-1.5 text-sm ring-1", status === s ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line")}>{s === "OPEN" ? "Open" : "Resolved"}</Link>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          {reports.length === 0 && <EmptyState title={status === "OPEN" ? "No open reports" : "No resolved reports"} />}
          {reports.map((r) => (
            <Card key={r.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 font-semibold text-rose-700"><Icon name="flag" size={15} /> {r.category}</p>
                  <p className="text-xs text-muted">
                    By <Link href={`/admin/users/${r.reporterId}`} className="underline">{r.reporter.name}</Link>
                    {r.againstUser && <> against <Link href={`/admin/users/${r.againstUserId}`} className="underline">{r.againstUser.name}</Link></>}
                    {" · "}{fmtDateTime(r.createdAt)}
                  </p>
                </div>
                {r.ride && <Link href={`/admin/rides/${r.rideId}`} className="text-xs text-brand-700 underline">{r.ride.stops[0]?.place.nameEn} → {r.ride.stops[r.ride.stops.length - 1]?.place.nameEn}</Link>}
              </div>
              <p className="mt-2 text-sm">{r.text}</p>
              {r.status === "OPEN" ? <ResolveReport id={r.id} /> : r.adminNote && <p className="mt-2 rounded-lg bg-cream px-3 py-2 text-xs">Admin note: {r.adminNote}</p>}
            </Card>
          ))}
        </div>
        <Card className="p-4 lg:self-start">
          <p className="mb-2 font-semibold">Low ratings (&lt; 3.5)</p>
          {lowRated.length === 0 && <p className="text-sm text-muted">Nobody below 3.5 ★.</p>}
          <ul className="space-y-1.5 text-sm">
            {lowRated.map((u) => (
              <li key={u.id} className="flex justify-between">
                <Link href={`/admin/users/${u.id}`} className="hover:underline">{u.name} <span className="text-xs text-muted">{u.role.toLowerCase()}</span></Link>
                <span className="font-semibold text-rose-600">★ {u.avgRating.toFixed(1)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
