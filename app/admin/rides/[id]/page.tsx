import { metresText, type ExtraDistance } from "@/lib/extra-distance";
import type { Metered } from "@/lib/meter";
import { stopPoint } from "@/lib/stop-point";
import { ArrivalCard } from "@/components/ride/ArrivalCard";
import { arrivalView } from "@/lib/ride-view";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FareEditor } from "@/components/admin/FareEditor";
import { ActionForm, SubmitButton } from "@/components/forms";
import { LiveRefresh } from "@/components/LiveRefresh";
import { LiveTripMap } from "@/components/ride/LiveTripMap";
import { Avatar, Card, inputCls, PageTitle, StatusPill } from "@/components/ui";
import { adminCancelRide } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { RIDE_STATUS_LABEL, RIDE_STATUS_TONE, tripLabel, tripSize } from "@/lib/constants";
import { db } from "@/lib/db";
import type { FareQuote } from "@/lib/fare";
import { cn, fmtDateTime, parseJSON, sar } from "@/lib/utils";

export const metadata = { title: "Ride detail" };

export default async function AdminRide({ params }: PageProps<"/admin/rides/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const r = await db.ride.findUnique({
    where: { id },
    include: {
      passenger: true,
      driver: { include: { driver: { include: { category: true } } } },
      city: true,
      category: true,
      pickupPlace: true,
      stops: { include: { place: true }, orderBy: { order: "asc" } },
      assignments: { include: { driver: true, admin: true }, orderBy: { createdAt: "asc" } },
      ratings: { include: { fromUser: true } },
      reports: { include: { reporter: true } },
      notifications: { orderBy: { createdAt: "asc" }, include: { user: { select: { name: true, role: true } } } },
    },
  });
  if (!r) notFound();
  const fb = parseJSON<Partial<FareQuote & { km: number; extensions: { label: string; amount: number }[]; overtime: { overMin: number; chargedMin: number; perMin: number; charge: number } | null; extra: ExtraDistance | null; driven: Metered | null; hours: number; ratePerHour: number }>>(r.fareBreakdown, {});
  const services = parseJSON<string[]>(r.services, []);
  const live = ["OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"].includes(r.status);

  const timeline: [string, Date | null][] = [
    ["Booked", r.createdAt],
    ["Chauffeur assigned by admin", r.assignedAt],
    ["Chauffeur accepted (contacts shared)", r.acceptedAt],
    ["Chauffeur arrived at pickup", r.arrivedAt],
    ["Code verified, trip started", r.startedAt],
    ["Completed", r.completedAt],
    ...(r.cancelledAt ? ([[`Cancelled by ${r.cancelledBy?.toLowerCase() ?? "?"}`, r.cancelledAt]] as [string, Date][]) : []),
  ];

  return (
    <div className="space-y-5">
      {live && <LiveRefresh seconds={6} />}
      <Link href="/admin/rides" className="text-sm text-muted hover:text-ink">← All rides</Link>
      <PageTitle
        title={`${r.stops[0]?.place.nameEn} → ${r.stops[r.stops.length - 1]?.place.nameEn}`}
        sub={<>Ride <span className="font-mono">{r.id}</span> · {tripLabel(r.tripType, r.minutes) ?? r.city.nameEn} · booked {fmtDateTime(r.createdAt)} · pickup <b>{fmtDateTime(r.scheduledAt)}</b></>}
        action={
          <span className="flex items-center gap-2">
            {r.status === "COMPLETED" && (
              <a href={`/api/rides/${r.id}/receipt`} target="_blank" rel="noreferrer" className="rounded-xl bg-white px-3 py-1.5 text-sm font-semibold text-brand-700 ring-1 ring-line hover:ring-brand-300">Receipt PDF</a>
            )}
            <StatusPill status={r.status} label={RIDE_STATUS_LABEL[r.status]} tone={RIDE_STATUS_TONE[r.status]} />
          </span>
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <div className="grid gap-4 sm:grid-cols-2">
            <PersonCard title="Passenger" user={r.passenger} />
            {r.driver ? (
              <PersonCard title="Chauffeur" user={r.driver} extra={`${r.driver.driver?.carMake ?? ""} ${r.driver.driver?.carModel ?? ""} · ${r.driver.driver?.plateNumber ?? ""} · ${r.driver.driver?.category?.name ?? ""}`} href={r.driver.driver ? `/admin/verification/${r.driver.driver.id}` : undefined} />
            ) : (
              <Card className="flex items-center justify-center p-4 text-sm text-muted">No chauffeur assigned</Card>
            )}
          </div>

          <Card className="relative overflow-hidden">
            <LiveTripMap
              rideId={r.id}
              status={r.status}
              points={r.stops.map((s, i) => ({
                ...stopPoint(r, i, r.stops.length, s.place),
                kind: (i === 0 ? "pickup" : i === r.stops.length - 1 ? "drop" : "stop") as "pickup" | "drop" | "stop",
                label: s.place.nameEn,
              }))}
              mapClass="h-72 sm:h-96"
              statsClass="p-4"
            />
            <div className="pointer-events-none absolute left-3 top-3 z-[500] flex gap-2">
              <span className="rounded-full bg-white/95 px-3 py-1.5 text-sm font-semibold shadow">{r.tripType === "HOURLY" ? tripSize(r) : `${r.km} km`}</span>
              <span className="rounded-full bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white shadow">{sar(r.finalFare ?? r.offeredFare)}</span>
            </div>
          </Card>

          <Card className="p-5">
            <p className="mb-3 font-semibold">Route & stops</p>
            <ol className="space-y-2">
              {r.stops.map((s) => (
                <li key={s.id} className="flex items-center gap-3 text-sm">
                  <span className={cn("size-2.5 rounded-full", s.type === "PICKUP" ? "bg-emerald-500" : s.type === "DROPOFF" ? "bg-brand-700" : "bg-amber-500")} />
                  <span className="flex-1">{s.place.nameEn} <span className="text-xs text-muted">{s.place.nameAr}</span></span>
                  {s.breakMinutes > 0 && <span className="text-xs font-medium text-amber-700">{s.breakMinutes} min break</span>}
                  <span className="text-xs text-muted">{s.type.toLowerCase()}</span>
                </li>
              ))}
            </ol>
            <div className="mt-4 rounded-xl bg-cream p-3 text-sm">
              <p><b>Pickup spot:</b> {r.pickupPlace?.nameEn ?? "—"}{r.pickupNote ? ` · “${r.pickupNote}”` : ""}</p>
              {r.dropNote && <p><b>Drop-off spot:</b> {r.dropNote}</p>}
              {r.pickupLat != null && <a className="text-xs text-brand-700 underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${r.pickupLat},${r.pickupLng}`}>Passenger shared a one-time pin</a>}
            </div>
            <p className="mt-3 text-xs text-muted">
              {r.tripType === "HOURLY" ? tripSize(r) : `${r.km} km · ~${r.minutes} min`} · {r.seats} seat(s) · {r.category?.name ?? "any car"}{r.womenOnly ? " · women-only" : ""}{services.length ? ` · ${services.join(", ")}` : ""}
            </p>
            <ArrivalCard arrival={arrivalView(r)} className="mt-2" />
            {r.note && <p className="mt-1 text-xs text-muted">Note: “{r.note}”</p>}
          </Card>

          <Card className="overflow-x-auto">
            <div className="flex items-center justify-between px-5 pt-4">
              <p className="font-semibold">Chauffeur assignments ({r.assignments.length})</p>
              {["OPEN", "ASSIGNED", "ACCEPTED"].includes(r.status) && <Link href={`/admin/bookings/${r.id}`} className="text-sm font-medium text-brand-700 underline">{r.status === "OPEN" ? "Assign a chauffeur →" : "Re-assign →"}</Link>}
            </div>
            <table className="mt-2 w-full sm:min-w-[560px] text-sm stack-sm">
              <thead className="bg-cream text-left text-xs text-muted"><tr><th className="px-5 py-2">Chauffeur</th><th className="px-4">Assigned by</th><th className="px-4">Match</th><th className="px-4">Status</th><th className="px-4">Sent</th><th className="px-4">Answered</th></tr></thead>
              <tbody>
                {r.assignments.length === 0 && <tr><td colSpan={6} className="px-5 py-4 text-muted">Not assigned yet.</td></tr>}
                {r.assignments.map((a) => (
                  <tr key={a.id} className="border-t border-line">
                    <td data-label="" className="px-5 py-2">{a.driver.name} <span className="text-xs text-amber-600">★ {a.driver.avgRating.toFixed(1)}</span></td>
                    <td data-label="Assigned by" className="px-4 text-xs">{a.admin.name}</td>
                    <td data-label="Match" className="px-4 text-xs">{a.matchType ?? "–"}{a.distanceKm != null ? ` · ${a.distanceKm} km` : ""}</td>
                    <td data-label="Status" className={cn("px-4 text-xs font-medium", a.status === "ACCEPTED" && "text-emerald-700", (a.status === "DECLINED" || a.status === "EXPIRED") && "text-rose-600")}>{a.status.toLowerCase()}{a.note ? ` · ${a.note}` : ""}</td>
                    <td data-label="Sent" className="px-4 text-xs text-muted">{fmtDateTime(a.createdAt)}</td>
                    <td data-label="Answered" className="px-4 text-xs text-muted">{fmtDateTime(a.respondedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <Card className="p-5">
            <p className="mb-2 font-semibold">Notifications sent</p>
            <ul className="space-y-1.5 text-xs">
              {r.notifications.map((n) => (
                <li key={n.id} className="flex gap-2">
                  <span className="w-28 shrink-0 text-muted">{fmtDateTime(n.createdAt)}</span>
                  <span className="w-24 shrink-0 truncate font-medium">{n.user.name}</span>
                  <span className="text-ink">{n.title}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <p className="mb-3 font-semibold">Fare</p>
            <FareEditor rideId={r.id} fare={r.finalFare ?? r.offeredFare} min={r.minFare} recommended={r.recommendedFare} locked={["CANCELLED", "EXPIRED"].includes(r.status)} />
            <dl className="mt-4 space-y-1 border-t border-line pt-3 text-sm">
              <Row k="Trip price" v={sar(r.offeredFare)} />
              <Row k="Final fare" v={<b>{sar(r.finalFare)}</b>} />
              <Row k="VAT" v={sar(r.vat)} />
              <Row k="Commission" v={sar(r.commission)} />
            </dl>
            <div className="mt-3 space-y-0.5 border-t border-line pt-3 text-xs text-muted">
              {r.tripType === "HOURLY" ? (
                <>
                  <Row k="Rate per hour" v={sar(fb.ratePerHour)} />
                  <Row k="Hours" v={String(fb.hours ?? Math.round(r.minutes / 60))} />
                  <Row k="Fixed price" v="No km, stops or traffic" />
                </>
              ) : (
                <>
              <Row k="Base" v={sar(fb.base)} />
              <Row k={`Distance ${r.km} km`} v={sar(fb.kmCost)} />
              <Row k="Extra stops" v={sar(fb.stopCost)} />
              <Row k={`Waiting ${r.breakMinutes} min`} v={sar(fb.breakCost)} />
              {fb.trafficCost != null ? (
                <Row k={`Traffic${fb.trafficLabel ? ` (${fb.trafficLabel})` : ""}`} v={sar(fb.trafficCost)} />
              ) : (
                <Row k="Traffic ×" v={`${fb.trafficMult ?? 1}${fb.trafficLabel ? ` (${fb.trafficLabel})` : ""}`} />
              )}
                </>
              )}
              {fb.bookingFee ? <Row k="Booking fee (before VAT)" v={sar(fb.bookingFee)} /> : null}
              {(fb.categoryMult ?? 1) !== 1 && <Row k="Car type ×" v={String(fb.categoryMult)} />}
              {fb.kind && <Row k="Priced as" v={fb.kind === "intercity" ? "City to city" : fb.kind === "hourly" ? "Hourly" : "In city"} />}
              {fb.driven && (
                <>
                  <Row k={`Meter: ${fb.driven.km} km driven (${fb.driven.bookedKm} km booked)`} v={sar(fb.driven.fare)} />
                  {!fb.driven.gps && <Row k="GPS was lost at the end" v="Not below the agreed price" />}
                </>
              )}
              {fb.extensions?.map((e, i) => <Row key={i} k={`Extension: ${e.label}`} v={`+ ${sar(e.amount)}`} />)}
              {fb.overtime && fb.overtime.overMin > 0 && <Row k={`Overtime ${fb.overtime.overMin} min (${fb.overtime.chargedMin} charged × ${sar(fb.overtime.perMin)})`} v={`+ ${sar(fb.overtime.charge)}`} />}
              {fb.extra && <Row k={`Past the drop-off: ${metresText(fb.extra.meters)} × ${sar(fb.extra.perKm)}/km`} v={`+ ${sar(fb.extra.charge)}`} />}
            </div>
          </Card>

          <Card className="p-5">
            <p className="mb-3 font-semibold">Timeline</p>
            <ol className="space-y-2 text-sm">
              {timeline.map(([l, at]) => (
                <li key={l} className="flex items-center gap-2">
                  <span className={cn("size-2 rounded-full", at ? (l.startsWith("Cancelled") ? "bg-rose-500" : "bg-emerald-500") : "bg-line")} />
                  <span className={cn("flex-1", !at && "text-muted")}>{l}</span>
                  <span className="text-xs text-muted">{at ? fmtDateTime(at) : ""}</span>
                </li>
              ))}
            </ol>
            {r.cancelReason && <p className="mt-3 text-xs text-muted">Reason: {r.cancelReason}</p>}
          </Card>

          {(r.ratings.length > 0 || r.reports.length > 0) && (
            <Card className="space-y-2 p-5 text-sm">
              <p className="font-semibold">Ratings & reports</p>
              {r.ratings.map((x) => <p key={x.id}><span className="text-amber-500">{"★".repeat(x.stars)}</span> by {x.fromUser.name}{x.comment ? `: “${x.comment}”` : ""}</p>)}
              {r.reports.map((x) => <p key={x.id} className="text-rose-700">Report: {x.category} by {x.reporter.name}: {x.text} ({x.status.toLowerCase()})</p>)}
            </Card>
          )}

          {live && (
            <Card className="p-5">
              <p className="mb-2 font-semibold text-rose-700">Cancel ride</p>
              <ActionForm action={adminCancelRide.bind(null, r.id)} className="space-y-2">
                <input name="reason" placeholder="Reason (sent to both sides)" className={inputCls} />
                <SubmitButton variant="danger" size="sm">Cancel ride</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex justify-between gap-2"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>;
}

function PersonCard({ title, user, extra, href }: { title: string; user: { id: string; name: string; phone: string | null; photo: string | null; avgRating: number; ratingCount: number }; extra?: string; href?: string }) {
  return (
    <Card className="p-4">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{title}</p>
      <div className="flex items-center gap-3">
        <Avatar name={user.name} src={user.photo} size={44} />
        <div className="min-w-0">
          <Link href={href ?? `/admin/users/${user.id}`} className="font-semibold hover:underline">{user.name}</Link>
          <p className="text-xs text-muted">{user.phone} · {user.ratingCount ? `★ ${user.avgRating.toFixed(1)}` : "no ratings"}</p>
          {extra && <p className="truncate text-xs text-muted">{extra}</p>}
        </div>
      </div>
    </Card>
  );
}
