import Link from "next/link";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Avatar, Card, EmptyState, PageTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { cn, fmtDateTime, nowMs, timeAgo } from "@/lib/utils";

export const metadata = { title: "Chauffeur verification" };

const TABS = [
  { key: "PENDING", label: "Waiting" },
  { key: "REJECTED", label: "Changes requested" },
  { key: "APPROVED", label: "Approved" },
  { key: "DRAFT", label: "Not submitted" },
] as const;

export default async function VerificationQueue({ searchParams }: PageProps<"/admin/verification">) {
  await requireAdmin();
  const sp = await searchParams;
  const tab = (TABS.find((t) => t.key === sp.tab)?.key ?? "PENDING") as (typeof TABS)[number]["key"];
  const [counts, drivers] = await Promise.all([
    db.driverProfile.groupBy({ by: ["verification"], _count: true }),
    db.driverProfile.findMany({
      where: { verification: tab },
      include: { user: { include: { city: true } }, category: true, _count: { select: { documents: true, routes: true } } },
      orderBy: tab === "PENDING" ? { submittedAt: "asc" } : { submittedAt: "desc" },
      take: 100,
    }),
  ]);
  const soon = nowMs() + 30 * 86400_000;

  return (
    <div>
      <LiveRefresh seconds={15} />
      <PageTitle title="Chauffeur verification" sub="Check photo, ID/Iqama, licence, registration and car photos before a chauffeur can take rides." />
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link key={t.key} href={`?tab=${t.key}`} className={cn("rounded-full px-3.5 py-1.5 text-sm font-medium ring-1", tab === t.key ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line hover:ring-brand-300")}>
            {t.label} <span className="opacity-70">{counts.find((c) => c.verification === t.key)?._count ?? 0}</span>
          </Link>
        ))}
      </div>
      {drivers.length === 0 ? (
        <EmptyState title={tab === "PENDING" ? "No chauffeurs waiting 🎉" : "Nothing here"} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {drivers.map((d) => {
            const expiring = (d.licenseExpiry && d.licenseExpiry.getTime() < soon) || (d.insuranceExpiry && d.insuranceExpiry.getTime() < soon);
            return (
              <Link key={d.id} href={`/admin/verification/${d.id}`}>
                <Card className="flex items-center gap-3 p-4 transition hover:ring-brand-300">
                  <Avatar name={d.user.name} src={d.user.photo} size={48} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{d.user.name}</p>
                    <p className="truncate text-sm text-muted">
                      {d.carMake} {d.carModel} · <span className="font-mono">{d.plateNumber ?? "no plate"}</span> · {d.category?.name ?? "—"} · {d.user.city?.nameEn}
                    </p>
                    <p className="text-xs text-muted">
                      {d._count.documents} docs · {d._count.routes} routes · {d.submittedAt ? `submitted ${timeAgo(d.submittedAt)}` : "not submitted"}
                      {expiring && <span className="ml-1 font-medium text-amber-700">· ⚠ document expiring</span>}
                    </p>
                  </div>
                  <span className="text-xs text-muted">{fmtDateTime(d.submittedAt)}</span>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
