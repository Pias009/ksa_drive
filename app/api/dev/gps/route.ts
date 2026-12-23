import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { gpsReport } from "@/lib/dev-gps";

export async function GET() {
  const user = await getUser();
  if (user?.role !== "SUPER_ADMIN") return NextResponse.json({ error: "Not allowed" }, { status: user ? 403 : 401 });
  return NextResponse.json(await gpsReport(), { headers: { "Cache-Control": "no-store" } });
}
