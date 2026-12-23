import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";

// The chauffeur's phone reports its position here while online or on a trip. Only the latest one is kept, and
// only the admin live map reads it. Also counts as the "still active" heartbeat.
export async function POST(req: Request) {
  const user = await getUser();
  if (!user || user.role !== "DRIVER") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const lat = body?.lat;
  const lng = body?.lng;
  if (typeof lat !== "number" || typeof lng !== "number" || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) {
    return NextResponse.json({ error: "Invalid position" }, { status: 400 });
  }
  const now = new Date();
  const { count } = await db.driverProfile.updateMany({
    where: { userId: user.id, availability: { in: ["ONLINE", "ON_TRIP"] } },
    data: { lat, lng, locAt: now, lastSeenAt: now },
  });
  return NextResponse.json({ saved: count > 0 });
}
