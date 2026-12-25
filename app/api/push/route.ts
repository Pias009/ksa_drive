import { z } from "zod";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fromApp, json } from "@/lib/mobile-api";

const schema = z.object({ token: z.string().regex(/^[\w:.-]{20,1024}$/), off: z.boolean().optional() });

// The app after login: POST { token } → this phone gets the user's push messages. Before logout: { token, off: true }.
export async function POST(request: Request) {
  if (!fromApp(request)) return json({ error: "Only for the goti app." }, 403);
  const user = await getUser();
  if (!user) return json({ error: "Unauthorized" }, 401);
  const body = schema.safeParse(await request.json().catch(() => null));
  if (!body.success) return json({ error: "Check the token." }, 400);
  const { token, off } = body.data;
  if (off) await db.pushToken.deleteMany({ where: { token, userId: user.id } });
  // one phone holds one login: the last account to log in on it gets the messages
  else await db.pushToken.upsert({ where: { token }, create: { token, userId: user.id }, update: { userId: user.id } });
  return json({ ok: true });
}
