import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/forms";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Card, EmptyState, Field, inputCls, PageTitle, StatusPill } from "@/components/ui";
import { saveHourly } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { RIDE_STATUS_LABEL, RIDE_STATUS_TONE } from "@/lib/constants";
import { db } from "@/lib/db";
import { sweepStale } from "@/lib/dispatch";
import { getSettings } from "@/lib/settings";
import { cn, fmtDateTime, ksaStartOfDay, leadLabel, nowMs, sar, timeAgo } from "@/lib/utils";

export const metadata = { title: "Hourly bookings" };

function until(ms: number) {
  const m = Math.round(ms / 60000);
  if (m < 0) return `${-m} min late`;
  if (m < 60) return `in ${m} min`;
  if (m < 1440) return `in ${Math.floor(m / 60)}h ${m % 60}m`;
  return `in ${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
}

/**
 * Admin control for hourly chauffeur bookings, like the other booking types: switch it on/off, set the
 * rate and limits, and follow every hourly booking from pending → assigned → on trip → done.
 * Assigning a chauffeur and changing the price happen on the booking page (/admin/bookings/[id]).
 */
export default async function HourlyAdmin() {
  await requireAdmin();
  await sweepStale();
  const s = await getSettings();
  const include = {
    passenger: { select: { name: true, phone: true } },
    driver: { select: { name: true } },
    category: { select: { name: true } },
    stops: { include: { place: true }, orderBy: { order: "asc" as const } },
  };
  const hourly = { tripType: "HOURLY" as const };
  const monthStart = new Date(ksaStartOfDay());
  monthStart.setDate(1);
  const [pending, assigned, upcoming, live, recent, today, month] = await Promise.all([
    db.ride.findMany({ where: { ...hourly, status: "OPEN" }, include, orderBy: { scheduledAt: "asc" } }),
    db.ride.findMany({ where: { ...hourly, status: "ASSIGNED" }, include, orderBy: { scheduledAt: "asc" } }),
    db.ride.findMany({ where: { ...hourly, status: "ACCEPTED" }, include, orderBy: { scheduledAt: "asc" }, take: 50 }),
    db.ride.findMany({ where: { ...hourly, status: { in: ["DRIVER_ARRIVED", "STARTED"] } }, include, orderBy: { scheduledAt: "asc" } }),
    db.ride.findMany({ where: { ...hourly, status: { in: ["COMPLETED", "CANCELLED", "EXPIRED"] } }, include, orderBy: { scheduledAt: "desc" }, take: 20 }),
    db.ride.count({ where: { ...hourly, createdAt: { gte: new Date(ksaStartOfDay()) } } }),
    db.ride.aggregate({ where: { ...hourly, status: "COMPLETED", completedAt: { gte: monthStart } }, _sum: { finalFare: true }, _count: true }),
  ]);
  const now = nowMs();
  const on = s.hourlyEnabled !== 0;

  type Row = (typeof pending)[number];
  const row = (r: Row, action?: React.ReactNode) => {
    const hours = Math.round(r.minutes / 60);
    const left = (r.scheduledAt?.getTime() ?? now) - now;
    const open = ["OPEN", "ASSIGNED", "ACCEPTED"].includes(r.status);
    const urgent = r.status === "OPEN" && left < 60 * 60_000;
    return (
      <li key={r.id}>
        <Link
          href={open ? `/admin/bookings/${r.id}` : `/admin/rides/${r.id}`}
          className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-white px-4 py-3 ring-1 transition hover:ring-brand-300", urgent ? "ring-rose-300" : "ring-line")}
        >
          <div className={cn("w-28 shrink-0 rounded-xl px-2.5 py-1.5 text-center", urgent ? "bg-rose-50 text-rose-800" : "bg-brand-50 text-brand-800")}>
            <p className="text-xs">{fmtDateTime(r.scheduledAt)}</p>
            <p className="text-sm font-semibold">{open ? until(left) : `${hours} h`}</p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">
              {r.stops[0]?.place.nameEn} <span className="text-muted">· {hours} hours</span>
            </p>
            <p className="text-xs text-muted">
              {r.category?.name ?? "Any car"} · {r.passenger.name}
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

  const section = (title: string, rides: Row[], tone: string, empty: string, action?: (r: Row) => React.ReactNode) => (
    <section>
      <h2 className="mb-2 flex items-center gap-2 font-semibold">
        {title} <span className={cn("rounded-full px-2 text-sm", tone)}>{rides.length}</span>
      </h2>
      {rides.length === 0 ? <p className="text-sm text-muted">{empty}</p> : <ul className="space-y-2">{rides.map((r) => row(r, action?.(r)))}</ul>}
    </section>
  );

  return (
    <div className="space-y-6">
      <LiveRefresh seconds={10} />
      <PageTitle
        title="Hourly bookings"
        sub="Car and chauffeur booked by the hour from one pickup place. Open a booking to assign a chauffeur or change its price."
        action={<StatusPill status={on ? "ON" : "OFF"} label={on ? "Open for booking" : "Switched off"} tone={on ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"} />}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Waiting to assign" value={String(pending.length)} tone={pending.length ? "text-amber-600" : undefined} />
        <Stat label="Upcoming & on trip" value={String(assigned.length + upcoming.length + live.length)} />
        <Stat label="Booked today" value={String(today)} />
        <Stat label="Completed this month" value={`${month._count} · ${sar(Math.round(month._sum.finalFare ?? 0))}`} />
      </div>

      <Card className="p-5">
        <p className="font-semibold">Hourly settings</p>
        <p className="text-xs text-muted">Price = rate per hour × hours × car type (Fares &amp; traffic). VAT and the fare range apply as for trips.</p>
        <ActionForm action={saveHourly} className="mt-4 space-y-4">
          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl bg-cream px-4 py-3">
            <span>
              <span className="block text-sm font-semibold">Passengers can book hourly</span>
              <span className="block text-xs text-muted">Off hides the Hourly option in the app. Existing bookings stay.</span>
            </span>
            <input type="checkbox" name="hourlyEnabled" defaultChecked={on} className="size-6 accent-brand-600" />
          </label>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Rate per hour (SAR)" hint="Before VAT, Economy price">
              <input name="hourlyRate" type="number" min={1} step="any" required defaultValue={s.hourlyRate} className={inputCls} />
            </Field>
            <Field label="Shortest booking (hours)">
              <input name="hourlyMinHours" type="number" min={1} max={24} required defaultValue={s.hourlyMinHours} className={inputCls} />
            </Field>
            <Field label="Longest booking (hours)">
              <input name="hourlyMaxHours" type="number" min={1} max={24} required defaultValue={s.hourlyMaxHours} className={inputCls} />
            </Field>
            <Field label="Book ahead (minutes)" hint={`Now: ${leadLabel(s.hourlyMinLeadMin)}`}>
              <input name="hourlyMinLeadMin" type="number" min={0} required defaultValue={s.hourlyMinLeadMin} className={inputCls} />
            </Field>
          </div>
          <SubmitButton>Save hourly settings</SubmitButton>
        </ActionForm>
      </Card>

      <section>
        <h2 className="mb-2 flex items-center gap-2 font-semibold">
          Pending · waiting for you to assign <span className="rounded-full bg-amber-100 px-2 text-sm text-amber-900">{pending.length}</span>
        </h2>
        {pending.length === 0 ? (
          <EmptyState title="No hourly bookings waiting" />
        ) : (
          <ul className="space-y-2">{pending.map((r) => row(r, <span className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white">Assign chauffeur →</span>))}</ul>
        )}
      </section>
      {section("Assigned · waiting for chauffeur to accept", assigned, "bg-violet-100 text-violet-900", "None.")}
      {section("Upcoming · chauffeur confirmed", upcoming, "bg-sky-100 text-sky-900", "None.")}
      {section("On trip now", live, "bg-emerald-100 text-emerald-900", "None.")}
      {section("Recent · finished or cancelled", recent, "bg-stone-100 text-stone-700", "No finished hourly bookings yet.")}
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
