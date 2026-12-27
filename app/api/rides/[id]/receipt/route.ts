import { metresText, type ExtraDistance } from "@/lib/extra-distance";
import { getUser } from "@/lib/auth";
import { BRAND, tripLabel } from "@/lib/constants";
import { db } from "@/lib/db";
import { receiptPdf } from "@/lib/receipt-pdf";
import { parseJSON } from "@/lib/utils";

const TZ = "Asia/Riyadh";
const when = (d: Date | null) =>
  d ? d.toLocaleString("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : "-";

/**
 * GET /api/rides/:id/receipt — the PDF receipt of a completed ride, for its passenger, its chauffeur or an admin.
 * Opens in the browser; `?download=1` saves it instead.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/rides/[id]/receipt">) {
  const user = await getUser();
  if (!user) return new Response("Please log in.", { status: 401 });
  const { id } = await ctx.params;
  const ride = await db.ride.findUnique({
    where: { id },
    include: {
      passenger: { select: { name: true } },
      driver: { select: { name: true, driver: { select: { carMake: true, carModel: true, carColor: true, plateNumber: true } } } },
      category: { select: { name: true } },
      stops: { include: { place: { select: { nameEn: true } } }, orderBy: { order: "asc" } },
    },
  });
  const isAdmin = user.role === "ADMIN" || user.role === "SUPER_ADMIN";
  if (!ride || (ride.passengerId !== user.id && ride.driverId !== user.id && !isAdmin)) return new Response("Receipt not found.", { status: 404 });
  if (ride.status !== "COMPLETED") return new Response("The receipt is ready once the ride is completed.", { status: 409 });

  const fb = parseJSON<{ tripFare?: number; waiting?: { chargedMin: number; charge: number }; extensions?: { label: string; amount: number }[]; extTotal?: number; overtime?: { chargedMin: number; charge: number } | null; extra?: ExtraDistance | null; driven?: { km: number } | null }>(ride.fareBreakdown, {});
  const total = ride.finalFare ?? ride.offeredFare;
  const mins = ride.startedAt && ride.completedAt ? Math.max(1, Math.round((ride.completedAt.getTime() - ride.startedAt.getTime()) / 60_000)) : ride.minutes;
  const hourly = ride.tripType === "HOURLY";
  const number = `GT-${ride.id.slice(-8).toUpperCase()}`;
  const car = ride.driver?.driver;

  const pdf = receiptPdf({
    number,
    issuedAt: when(ride.completedAt),
    passenger: ride.passenger.name,
    chauffeur: ride.driver?.name ?? "",
    car: car ? [car.carColor, car.carMake, car.carModel].filter(Boolean).join(" ") : "",
    plate: car?.plateNumber ?? "",
    category: ride.category?.name ?? "Any",
    tripLabel: tripLabel(ride.tripType, ride.minutes) ?? "Trip",
    stops: (hourly ? ride.stops.slice(0, 1) : ride.stops).map((s, i, all) => ({
      kind: i === 0 ? "Pickup" : i === all.length - 1 ? "Drop-off" : `Stop ${i}`,
      name: s.place.nameEn,
    })),
    pickupAt: when(ride.scheduledAt),
    startedAt: when(ride.startedAt),
    endedAt: when(ride.completedAt),
    duration: `${Math.floor(mins / 60) ? `${Math.floor(mins / 60)} h ` : ""}${mins % 60} min`,
    distance: hourly ? null : `${fb.driven?.km ?? ride.km} km`,
    tripFare: fb.tripFare ?? total - (fb.waiting?.charge ?? 0) - (fb.extTotal ?? 0) - (fb.overtime?.charge ?? 0) - (fb.extra?.charge ?? 0),
    waiting: fb.waiting ? { minutes: fb.waiting.chargedMin, charge: fb.waiting.charge } : null,
    extensions: fb.extensions ?? [],
    overtime: fb.overtime ? { minutes: fb.overtime.chargedMin, charge: fb.overtime.charge } : null,
    extra: fb.extra ? { distance: metresText(fb.extra.meters), charge: fb.extra.charge } : null,
    vat: ride.vat,
    total,
    payment: "Cash",
    company: { name: BRAND.name, site: "goti.site", email: BRAND.supportEmail },
  });

  const download = new URL(request.url).searchParams.get("download") === "1";
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="goti-receipt-${number}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
