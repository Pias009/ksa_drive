"use server";

import { revalidatePath } from "next/cache";
import { safe, type ActionState } from "@/lib/action-state";
import { authSuperAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit, notifyMany } from "@/lib/notify";
import { cleanTimings, DEFAULT_TIMINGS, TIMING_KEYS, TIMINGS, type Timings } from "@/lib/timings";
import { getTimings, saveTimings } from "@/lib/timings-store";

async function store(adminId: string, next: Timings) {
  const before = await getTimings();
  const changed = TIMING_KEYS.filter((k) => before[k] !== next[k]);
  if (changed.length === 0) return 0;
  await saveTimings(next);
  await audit(adminId, "DEV_TIMINGS", "setting", null, changed.map((k) => `${TIMINGS[k].label}: ${before[k]} → ${next[k]}`).join(", "));
  revalidatePath("/dev");
  return changed.length;
}

export async function saveDelays(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await authSuperAdmin();
    if (fd.get("useDefaults")) {
      await store(me.id, DEFAULT_TIMINGS);
      return { ok: "All delays are back to the defaults." };
    }
    const raw: Record<string, unknown> = Object.fromEntries(TIMING_KEYS.map((k) => [k, fd.get(k)]));
    raw.loadingOn = fd.get("loadingOn") ? 1 : 0; // an unticked checkbox isn't sent
    for (const k of TIMING_KEYS) {
      const n = raw[k] === null || raw[k] === "" ? NaN : Number(raw[k]);
      const { min, max, unit, label } = TIMINGS[k];
      if (!(n >= min && n <= max)) throw new Error(`${label}: enter ${min} to ${max} ${unit}.`);
    }
    const n = await store(me.id, cleanTimings(raw));
    return { ok: n ? "Saved. Open pages pick it up within about a minute." : "Nothing changed." };
  });
}

const LEVELS = ["INFO", "WARN", "CRITICAL"];
const PAGES = ["/admin", "/admin/live-map", "/admin/active-drivers", "/admin/bookings"];

/** Popup + bell in the admin panel of every admin. */
export async function sendAdminAlert(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const me = await authSuperAdmin();
    const level = String(fd.get("level"));
    const url = String(fd.get("url"));
    const title = String(fd.get("title") ?? "").trim().slice(0, 80);
    const body = String(fd.get("body") ?? "").trim().slice(0, 300);
    if (!LEVELS.includes(level) || !PAGES.includes(url)) throw new Error("Choose a level and a page.");
    if (title.length < 3 || body.length < 3) throw new Error("Write a title and a message.");
    const admins = await db.user.findMany({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] }, status: "ACTIVE" }, select: { id: true } });
    await notifyMany(admins.map((a) => ({ userId: a.id, type: `DEV_ALERT_${level}`, title, body, url })));
    await audit(me.id, "DEV_ALERT", "notification", null, `${level}: ${title} (${admins.length})`);
    revalidatePath("/dev");
    return { ok: `Alert sent to ${admins.length} admin${admins.length === 1 ? "" : "s"}.` };
  });
}
