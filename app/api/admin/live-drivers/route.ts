import { NextResponse } from "next/server";
import { getUser, isAdmin } from "@/lib/auth";
import { liveDrivers } from "@/lib/live-drivers";

// Polled every second by the admin live map, so it does nothing but read the latest positions.
export async function GET() {
  const user = await getUser();
  if (!user || !isAdmin(user.role)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ drivers: await liveDrivers() }, { headers: { "Cache-Control": "no-store" } });
}
