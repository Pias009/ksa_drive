import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { getRideView } from "@/lib/ride-view";

export async function GET(_req: Request, ctx: RouteContext<"/api/rides/[id]">) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const view = await getRideView(id, user);
  if (!view) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(view, { headers: { "Cache-Control": "no-store" } });
}
