import { NextResponse } from "next/server";
import { getTimings } from "@/lib/timings-store";

// The delays set in the dev panel. Public (no personal data) and the same for everyone, so a CDN may keep it briefly.
export async function GET() {
  return NextResponse.json(await getTimings(), { headers: { "Cache-Control": "public, max-age=0, s-maxage=5, stale-while-revalidate=10" } });
}
