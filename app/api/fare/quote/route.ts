import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { activeDriverCounts } from "@/lib/dispatch";
import { quoteTrip } from "@/lib/quote";

function validPoint(p: unknown) {
  const o = p as { lat?: unknown; lng?: unknown } | null;
  return o && typeof o.lat === "number" && typeof o.lng === "number" && Number.isFinite(o.lat) && Number.isFinite(o.lng) ? { lat: o.lat, lng: o.lng } : null;
}

// POST { placeIds: string[], breaks: number[], categoryId?: string, at?: string }
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const placeIds: string[] = Array.isArray(body.placeIds) ? body.placeIds.filter(Boolean) : [];
    const quote = await quoteTrip({
      placeIds,
      breaks: Array.isArray(body.breaks) ? body.breaks.map(Number) : [],
      categoryId: body.categoryId || null,
      at: body.at ? new Date(body.at) : null,
      pickupPoint: validPoint(body.pickupPoint),
      hours: Number.isFinite(Number(body.hours)) && Number(body.hours) > 0 ? Number(body.hours) : null,
    });
    const drivers = await activeDriverCounts(quote.cityId, placeIds[0], placeIds[placeIds.length - 1]);
    return NextResponse.json({ quote, drivers });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not quote" }, { status: 400 });
  }
}
