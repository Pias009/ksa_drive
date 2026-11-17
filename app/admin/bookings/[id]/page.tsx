import { stopPoint } from "@/lib/stop-point";
import { ArrivalCard } from "@/components/ride/ArrivalCard";
import { arrivalView } from "@/lib/ride-view";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/admin/ActionButton";
import { DriverPicker } from "@/components/admin/DriverPicker";
import { FareEditor } from "@/components/admin/FareEditor";
import { LiveRefresh } from "@/components/LiveRefresh";
import { MapView } from "@/components/map/MapView";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, inputCls, PageTitle, StatusPill } from "@/components/ui";
import { adminCancelRide, unassignDriver } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { RIDE_STATUS_LABEL, RIDE_STATUS_TONE, tripLabel, tripSize } from "@/lib/constants";
import { db } from "@/lib/db";
import { rankDriversForRide } from "@/lib/dispatch";
import { cn, fmtDateTime, parseJSON, sar } from "@/lib/utils";

export const metadata = { title: "Assign chauffeur" };

export default async function AssignBooking({ params }: PageProps<"/admin/bookings/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const r = await db.ride.findUnique({
    where: { id },
    include: {
      passenger: true,
      driver: true,
      city: true,
      category: true,
      stops: { include: { place: true }, orderBy: { order: "asc" } },
      assignments: { include: { driver: true, admin: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!r) notFound();
  const canAssign = ["OPEN", "ASSIGNED", "ACCEPTED"].includes(r.status);
  const drivers = canAssign ? await rankDriversForRide(id) : [];
  const services = await db.service.findMany();
  const svc = parseJSON<string[]>(r.services, []).map((k) => services.find((s) => s.key === k)?.label ?? k);

  return (
    <div className="space-y-5">
      <LiveRefresh seconds={10} />
      <Link href="/admin/bookings" className="text-sm text-muted hover:text-ink">← Bookings</Link>
      <PageTitle
        title={`${r.stops[0]?.place.nameEn} → ${r.stops[r.stops.length - 1]?.place.nameEn}`}
        sub={<>Pickup <b>{fmtDateTime(r.scheduledAt)}</b> · {tripLabel(r.tripType, r.minutes) ?? `${r.city.nameEn} trip`} · <Link href={`/admin/rides/${r.id}`} className="text-brand-700 underline">full ride details</Link></>}
        action={<StatusPill status={r.status} label={RIDE_STATUS_LABEL[r.status]} tone={RIDE_STATUS_TONE[r.status]} />}
      />

      <Card className="overflow-hidden">
        <div className="relative">
          <MapView
            points={[
              ...r.stops.map((s, i) => ({
                ...stopPoint(r, i, r.stops.length, s.place),
                kind: (i === 0 ? "pickup" : i === r.stops.length - 1 ? "drop" : "stop") as "pickup" | "drop" | "stop",
                label: stopPoint(r, i, r.stops.length, s.place).pinned ? `${s.place.nameEn} (passenger pin)` : s.place.nameEn,
              })),
              ...drivers
                .filter((d) => !d.ineligible && d.availability !== "OFFLINE" && d.areaLat != null)
                .map((d) => ({ lat: d.areaLat!, lng: d.areaLng!, kind: "car" as const, label: `${d.name} · ★ ${d.ratingCount ? d.rating.toFixed(1) : "new"}` })),
            ]}
            route
            stats
            theme="light"
            className="h-72 sm:h-96"
          />
          <div className="pointer-events-none absolute left-3 top-3 z-[500] flex flex-wrap gap-2">
            <span className="rounded-full bg-white/95 px-3 py-1.5 text-sm font-semibold shadow">{r.tripType === "HOURLY" ? tripSize(r) : `${r.km} km`}</span>
            <span className="rounded-full bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white shadow">{sar(r.finalFare ?? r.offeredFare)}</span>
            <span className="rounded-full bg-white/95 px-3 py-1.5 text-sm shadow">{fmtDateTime(r.scheduledAt)}</span>
          </div>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        <div className="space-y-4">
          <Card className="p-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">Booking</p>
            <ol className="space-y-2 text-sm">
              {r.stops.map((s) => (
                <li key={s.id} className="flex items-center gap-2">
                  <span className={cn("size-2.5 rounded-full", s.type === "PICKUP" ? "bg-emerald-500" : s.type === "DROPOFF" ? "bg-brand-700" : "bg-amber-500")} />
                  <span className="flex-1">{s.place.nameEn}</span>
                  {s.breakMinutes > 0 && <span className="text-xs text-amber-700">{s.breakMinutes}m break</span>}
                </li>
              ))}
            </ol>
            <dl className="mt-4 space-y-1 border-t border-line pt-3 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Passenger</dt><dd><Link href={`/admin/users/${r.passengerId}`} className="hover:underline">{r.passenger.name}</Link></dd></div>
              <div className="flex justify-between"><dt className="text-muted">Phone</dt><dd>{r.passenger.phone}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">{r.tripType === "HOURLY" ? "Booked" : "Distance"}</dt><dd>{r.tripType === "HOURLY" ? tripSize(r) : `${r.km} km · ~${r.minutes} min`}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Needs</dt><dd className="text-right">{r.seats} seat(s) · {r.category?.name ?? "any car"}{r.womenOnly ? " · women-only" : ""}</dd></div>
              {svc.length > 0 && <div className="flex justify-between"><dt className="text-muted">Services</dt><dd className="text-right">{svc.join(", ")}</dd></div>}
            </dl>
            <ArrivalCard arrival={arrivalView(r)} className="mt-3" />
            {r.note && <p className="mt-3 rounded-lg bg-cream px-3 py-2 text-xs text-muted">“{r.note}”</p>}
            {r.pickupNote && <p className="mt-2 text-xs"><b>Pickup:</b> {r.pickupNote}</p>}
            {r.dropNote && <p className="mt-1 text-xs"><b>Drop-off:</b> {r.dropNote}</p>}
          </Card>

          <Card className="p-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">Trip price</p>
            <FareEditor rideId={r.id} fare={r.finalFare ?? r.offeredFare} min={r.minFare} max={r.maxFare} recommended={r.recommendedFare} locked={["CANCELLED", "EXPIRED"].includes(r.status)} />
          </Card>

          {r.driver && ["ASSIGNED", "ACCEPTED"].includes(r.status) && (
            <Card className="space-y-2 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Current chauffeur</p>
              <p className="font-semibold">{r.driver.name} <span className="text-sm font-normal text-amber-600">★ {r.driver.avgRating.toFixed(1)}</span></p>
              <p className="text-sm text-muted">{r.status === "ASSIGNED" ? `Waiting for acceptance (sent ${fmtDateTime(r.assignedAt)})` : `Accepted ${fmtDateTime(r.acceptedAt)}`}</p>
              <ActionButton action={unassignDriver.bind(null, r.id)} variant="ghost" confirm="Remove this chauffeur?">Remove chauffeur</ActionButton>
            </Card>
          )}

          <Card className="p-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Assignment history</p>
            {r.assignments.length === 0 && <p className="text-sm text-muted">Not assigned yet.</p>}
            <ul className="space-y-2 text-sm">
              {r.assignments.map((a) => (
                <li key={a.id}>
                  <b>{a.driver.name}</b> · <span className={cn(a.status === "ACCEPTED" && "text-emerald-700", (a.status === "DECLINED" || a.status === "EXPIRED") && "text-rose-600")}>{a.status.toLowerCase()}</span>
                  <span className="block text-xs text-muted">by {a.admin.name} · {fmtDateTime(a.createdAt)}{a.note ? ` · ${a.note}` : ""}</span>
                </li>
              ))}
            </ul>
          </Card>

          {["OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"].includes(r.status) && (
            <Card className="p-5">
              <p className="mb-1 font-semibold text-rose-700">Cancel this booking</p>
              <p className="mb-2 text-xs text-muted">Works at any stage. The passenger{r.driverId ? " and the chauffeur are" : " is"} told with your reason.</p>
              <ActionForm action={adminCancelRide.bind(null, r.id)} className="flex flex-wrap gap-2">
                <input name="reason" placeholder="Reason (sent to both sides)" className={`${inputCls} min-w-0 flex-1`} />
                <SubmitButton variant="danger" size="sm">Cancel booking</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>

        <div>
          {canAssign ? (
            <DriverPicker
              rideId={r.id}
              currentDriverId={r.driverId}
              drivers={drivers.map((d) => ({ ...d, conflicts: d.conflicts.map((c) => ({ ...c, at: c.at ? fmtDateTime(c.at) : "now" })) }))}
            />
          ) : (
            <Card className="p-6 text-center text-sm text-muted">This booking is {RIDE_STATUS_LABEL[r.status].toLowerCase()}. No assignment needed.</Card>
          )}
        </div>
      </div>
    </div>
  );
}
