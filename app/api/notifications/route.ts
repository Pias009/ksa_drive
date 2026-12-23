import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";

// GET → latest notifications + unread count. POST { ids?: string[] } → mark read (all if no ids).
export async function GET(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const since = request.nextUrl.searchParams.get("since");
  // admin alerts (links into /admin) show only in the admin panel; ride messages only in the passenger/driver app
  const scope = request.nextUrl.searchParams.get("scope");
  const scoped = scope === "admin" ? { url: { startsWith: "/admin" } } : scope === "app" ? { AND: [{ OR: [{ url: null }, { NOT: { url: { startsWith: "/admin" } } }] }] } : {};
  const [items, unread] = await Promise.all([
    db.notification.findMany({
      where: { userId: user.id, ...scoped, ...(since ? { createdAt: { gt: new Date(since) } } : {}) },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    db.notification.count({ where: { userId: user.id, read: false, ...scoped } }),
  ]);
  return NextResponse.json({ userId: user.id, items, unread, now: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const ids: string[] | undefined = Array.isArray(body.ids) ? body.ids : undefined;
  const scope = request.nextUrl.searchParams.get("scope");
  const scoped = scope === "admin" ? { url: { startsWith: "/admin" } } : scope === "app" ? { AND: [{ OR: [{ url: null }, { NOT: { url: { startsWith: "/admin" } } }] }] } : {};
  await db.notification.updateMany({ where: { userId: user.id, read: false, ...scoped, ...(ids ? { id: { in: ids } } : {}) }, data: { read: true } });
  return NextResponse.json({ ok: true });
}
