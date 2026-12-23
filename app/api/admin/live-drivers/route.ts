import { NextResponse } from "next/server";
import { getUser, isAdmin } from "@/lib/auth";
import { liveDrivers } from "@/lib/live-drivers";

// Polled every second by the admin live map, so it does nothing but read the latest positions.
export async function GET() {
  const began = performance.now();
  const user = await getUser();
  if (!user || !isAdmin(user.role)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const drivers = await liveDrivers();
  return NextResponse.json({ drivers, took: performance.now() - began }, { headers: { "Cache-Control": "no-store" } });
}
