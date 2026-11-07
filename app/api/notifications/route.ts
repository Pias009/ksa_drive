import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";

// GET → latest notifications + unread count. POST { ids?: string[] } → mark read (all if no ids).
export async function GET(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const since = request.nextUrl.searchParams.get("since");
  const [items, unread] = await Promise.all([
    db.notification.findMany({
      where: { userId: user.id, ...(since ? { createdAt: { gt: new Date(since) } } : {}) },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    db.notification.count({ where: { userId: user.id, read: false } }),
  ]);
  return NextResponse.json({ items, unread, now: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const ids: string[] | undefined = Array.isArray(body.ids) ? body.ids : undefined;
  await db.notification.updateMany({ where: { userId: user.id, read: false, ...(ids ? { id: { in: ids } } : {}) }, data: { read: true } });
  return NextResponse.json({ ok: true });
}
