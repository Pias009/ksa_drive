import { NextResponse, type NextRequest } from "next/server";
import { getUser, isAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

const esc = (v: unknown) => {
  const s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: unknown[][]) => rows.map((r) => r.map(esc).join(",")).join("\n");

// GET /api/admin/export/rides?status=&city=  |  /api/admin/export/places
export async function GET(request: NextRequest, ctx: RouteContext<"/api/admin/export/[kind]">) {
  const user = await getUser();
  if (!user || !isAdmin(user.role)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { kind } = await ctx.params;
  const sp = request.nextUrl.searchParams;
  let body = "";

  if (kind === "places") {
    const places = await db.place.findMany({ include: { city: true }, orderBy: [{ cityId: "asc" }, { nameEn: "asc" }] });
    body = csv([["nameEn", "nameAr", "city", "kind", "lat", "lng", "status", "usageCount"], ...places.map((p) => [p.nameEn, p.nameAr, p.city.nameEn, p.kind, p.lat, p.lng, p.status, p.usageCount])]);
  } else if (kind === "rides") {
    const status = sp.get("status");
    const rides = await db.ride.findMany({
      where: {
        ...(status === "live" ? { status: { in: ["OPEN", "ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"] } } : status ? { status: status as "OPEN" } : {}),
        ...(sp.get("city") ? { cityId: sp.get("city")! } : {}),
        ...(["HOURLY", "RIYADH_DISTRICT", "STANDARD"].includes(sp.get("type") ?? "") ? { tripType: sp.get("type") as "HOURLY" } : {}),
      },
      include: { passenger: true, driver: true, city: true, stops: { include: { place: true }, orderBy: { order: "asc" } } },
      orderBy: { createdAt: "desc" },
      take: 5000,
    });
    body = csv([
      ["id", "createdAt", "pickupAt", "tripType", "city", "status", "route", "km", "breakMinutes", "passenger", "passengerPhone", "driver", "driverPhone", "offeredFare", "finalFare", "vat", "commission", "completedAt", "cancelReason"],
      ...rides.map((r) => [r.id, r.createdAt, r.scheduledAt, r.tripType, r.city.nameEn, r.status, r.stops.map((s) => s.place.nameEn).join(" > "), r.km, r.breakMinutes, r.passenger.name, r.passenger.phone, r.driver?.name, r.driver?.phone, r.offeredFare, r.finalFare, r.vat, r.commission, r.completedAt, r.cancelReason]),
    ]);
  } else {
    return NextResponse.json({ error: "Unknown export" }, { status: 404 });
  }

  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="goti-${kind}-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
