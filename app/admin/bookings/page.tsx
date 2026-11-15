import Link from "next/link";
import { DispatchSwitch } from "@/components/admin/DispatchSwitch";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Card, EmptyState, PageTitle, StatusPill } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { RIDE_STATUS_LABEL, RIDE_STATUS_TONE, tripLabel, tripSize } from "@/lib/constants";
import { db } from "@/lib/db";
import { sweepStale } from "@/lib/dispatch";
import { getSettings } from "@/lib/settings";
import { cn, fmtDateTime, nowMs, sar, timeAgo } from "@/lib/utils";

export const metadata = { title: "Bookings" };

function until(ms: number) {
  const m = Math.round(ms / 60000);
  if (m < 0) return `${-m} min late`;
  if (m < 60) return `in ${m} min`;
  return `in ${Math.floor(m / 60)}h ${m % 60}m`;
}

export default async function BookingsQueue({ searchParams }: PageProps<"/admin/bookings">) {
  await requireAdmin();
  const sp = await searchParams;
  await sweepStale(true);
  const s = await getSettings();
  const include = {
    passenger: { select: { name: true, phone: true, avgRating: true, ratingCount: true } },
    driver: { select: { name: true, avgRating: true, ratingCount: true } },
    city: true,
    stops: { include: { place: true }, orderBy: { order: "asc" as const } },
  };
  const [allWaiting, assigned, upcoming, online, categories] = await Promise.all([
    db.ride.findMany({ where: { status: "OPEN" }, include, orderBy: { scheduledAt: "asc" } }),
    db.ride.findMany({ where: { status: "ASSIGNED" }, include, orderBy: { scheduledAt: "asc" } }),
    db.ride.findMany({ where: { status: "ACCEPTED" }, include, orderBy: { scheduledAt: "asc" }, take: 50 }),
    db.driverProfile.count({ where: { availability: "ONLINE", verification: "APPROVED" } }),
    db.carCategory.findMany({ where: { enabled: true }, orderBy: { sort: "asc" } }),
  ]);
  const adminMode = s.adminDispatch !== 0;
  // pending bookings split by car type: Economy / Business / SUV (plus any booked without a car type)
  const tabs = [
    ...categories.map((c) => ({ key: c.key, name: c.name, rides: allWaiting.filter((r) => r.categoryId === c.id) })),
    ...(allWaiting.some((r) => !r.categoryId || !categories.some((c) => c.id === r.categoryId))
      ? [{ key: "other", name: "Other", rides: allWaiting.filter((r) => !r.categoryId || !categories.some((c) => c.id === r.categoryId)) }]
      : []),
  ];
  const tab = tabs.find((t) => t.key === sp.cat) ?? tabs.find((t) => t.rides.length > 0) ?? tabs[0];
  const waiting = tab?.rides ?? [];
  const now = nowMs();

  type Row = (typeof allWaiting)[number];
  const row = (r: Row, action: React.ReactNode) => {
    const left = (r.scheduledAt?.getTime() ?? now) - now;
    const urgent = left < 30 * 60_000;
    return (
      <li key={r.id}>
        <Link href={`/admin/bookings/${r.id}`} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-white px-4 py-3 ring-1 transition hover:ring-brand-300", urgent && r.status === "OPEN" ? "ring-rose-300" : "ring-line")}>
          <div className={cn("w-28 shrink-0 rounded-xl px-2.5 py-1.5 text-center", urgent ? "bg-rose-50 text-rose-800" : "bg-brand-50 text-brand-800")}>
            <p className="text-xs">{fmtDateTime(r.scheduledAt)}</p>
            <p className="text-sm font-semibold">{until(left)}</p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">
              {r.tripType === "HOURLY" ? (
                <>{r.stops[0]?.place.nameEn} <span className="text-muted">· {Math.round(r.minutes / 60)} hours</span></>
              ) : (
                <>{r.stops[0]?.place.nameEn} → {r.stops[r.stops.length - 1]?.place.nameEn}</>
              )}
              {r.stops.length > 2 && <span className="text-muted"> · +{r.stops.length - 2} stop(s)</span>}
            </p>
            <p className="text-xs text-muted">
              {`${tripLabel(r.tripType, r.minutes) ?? r.city.nameEn} · `}
              {r.passenger.name} · {r.tripType === "HOURLY" ? tripSize(r) : `${r.km} km`} · {r.seats} seat(s){r.womenOnly ? " · women-only" : ""} · booked {timeAgo(r.createdAt)}
              {r.driver ? ` · chauffeur ${r.driver.name}` : ""}
            </p>
          </div>
          <span className="font-semibold">{sar(r.finalFare ?? r.offeredFare)}</span>
          {action}
        </Link>
      </li>
    );
  };

  return (
    <div className="space-y-6">
      <LiveRefresh seconds={8} />
      <PageTitle
        title="Bookings"
        sub={
          adminMode
            ? `New bookings wait here. Assign the best-rated active chauffeur; they have ${s.driverAcceptMin} min to accept. ${online} chauffeurs active now.`
            : `New bookings are offered to chauffeurs of each car type; the first to accept gets the ride. ${online} chauffeurs active now.`
        }
      />

      <DispatchSwitch on={adminMode} />

      <section>
        <h2 className="mb-3 flex items-center gap-2 font-semibold">
          {adminMode ? "Pending · waiting for you to assign" : "Offered to chauffeurs · waiting for one to accept"}
          <span className="rounded-full bg-amber-100 px-2 text-sm text-amber-900">{allWaiting.length}</span>
        </h2>
        <nav aria-label="Car type" className="mb-3 flex gap-1 overflow-x-auto rounded-2xl bg-white p-1 ring-1 ring-line">
          {tabs.map((t) => {
            const on = t.key === tab?.key;
            return (
              <Link
                key={t.key}
                href={`/admin/bookings?cat=${t.key}`}
                aria-current={on ? "page" : undefined}
                className={cn("flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-semibold transition-colors", on ? "bg-brand-600 text-white" : "text-muted hover:bg-cream hover:text-ink")}
              >
                {t.name}
                <span className={cn("min-w-6 rounded-full px-1.5 text-center text-xs font-bold", on ? "bg-white/20 text-white" : t.rides.length ? "bg-amber-100 text-amber-900" : "bg-stone-100 text-muted")}>{t.rides.length}</span>
              </Link>
            );
          })}
        </nav>
        {waiting.length === 0 ? (
          <EmptyState title={`No pending ${tab?.name ?? ""} bookings`} />
        ) : (
          <ul className="space-y-2">{waiting.map((r) => row(r, <span className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white">Assign {tab?.name ?? ""} chauffeur →</span>))}</ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 flex items-center gap-2 font-semibold">
          Assigned · waiting for chauffeur to accept <span className="rounded-full bg-violet-100 px-2 text-sm text-violet-900">{assigned.length}</span>
        </h2>
        {assigned.length === 0 ? (
          <p className="text-sm text-muted">None.</p>
        ) : (
          <ul className="space-y-2">{assigned.map((r) => row(r, <StatusPill status={r.status} label={`Sent ${r.assignedAt ? timeAgo(r.assignedAt) : ""}`} tone={RIDE_STATUS_TONE.ASSIGNED} />))}</ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Confirmed upcoming rides ({upcoming.length})</h2>
        {upcoming.length === 0 ? (
          <p className="text-sm text-muted">None.</p>
        ) : (
          <Card className="divide-y divide-line">
            {upcoming.map((r) => (
              <Link key={r.id} href={`/admin/bookings/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm hover:bg-cream">
                <span className="w-32 text-muted">{fmtDateTime(r.scheduledAt)}</span>
                <span className="min-w-0 flex-1 truncate">{r.stops[0]?.place.nameEn} → {r.stops[r.stops.length - 1]?.place.nameEn}</span>
                <span>{r.driver?.name}</span>
                <StatusPill status={r.status} label={RIDE_STATUS_LABEL[r.status]} tone={RIDE_STATUS_TONE[r.status]} />
              </Link>
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}
