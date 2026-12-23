import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { getLiveTrip } from "@/lib/live-trip";

// The assigned car now: position, speed, km left and arrival time. For the booking's passenger and the team.
// GET /api/rides/[id]/live?v=<version of the road line already on screen>
export async function GET(req: NextRequest, ctx: RouteContext<"/api/rides/[id]/live">) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const live = await getLiveTrip(id, user, Number(req.nextUrl.searchParams.get("v")) || 0);
  if (!live) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(live, { headers: { "Cache-Control": "no-store" } });
}
