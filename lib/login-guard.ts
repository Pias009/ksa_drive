import "server-only";
import { headers } from "next/headers";
import { db } from "@/lib/db";

// Brute-force protection for password login: too many wrong passwords for one account, or from one IP,
// locks login for a while. Counters live in the database so every server instance shares them.
const WINDOW_MS = 15 * 60_000;
const LOCK_MS = 15 * 60_000;
const LIMITS = { id: 5, ip: 30 };

async function clientIp() {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim();
}

async function keysFor(identifier: string) {
  return { id: `id:${identifier}`, ip: `ip:${await clientIp()}` };
}

/** Throws a friendly message if this account or IP is locked out right now. */
export async function assertLoginAllowed(identifier: string) {
  const k = await keysFor(identifier);
  const rows = await db.loginAttempt.findMany({ where: { key: { in: [k.id, k.ip] } } });
  const now = Date.now();
  const locked = rows.find((r) => r.lockedUntil && r.lockedUntil.getTime() > now);
  if (locked) {
    const min = Math.ceil((locked.lockedUntil!.getTime() - now) / 60_000);
    throw new Error(`Too many wrong attempts. Try again in ${min} minute${min > 1 ? "s" : ""}, or use “Forgot password”.`);
  }
}

/** Count a wrong password for this account and IP; lock when a limit is reached. */
export async function recordLoginFailure(identifier: string) {
  const k = await keysFor(identifier);
  const now = new Date();
  for (const [kind, key] of [["id", k.id], ["ip", k.ip]] as const) {
    const row = await db.loginAttempt.findUnique({ where: { key } });
    const fresh = !row || now.getTime() - row.firstAt.getTime() > WINDOW_MS || (row.lockedUntil && row.lockedUntil < now);
    const count = fresh ? 1 : row!.count + 1;
    const lockedUntil = count >= LIMITS[kind] ? new Date(now.getTime() + LOCK_MS) : null;
    await db.loginAttempt.upsert({
      where: { key },
      create: { key, count, firstAt: now, lockedUntil },
      update: fresh ? { count, firstAt: now, lockedUntil } : { count, lockedUntil },
    });
  }
}

/** Successful login: forget the account's failures (the IP counter keeps running). */
export async function clearLoginFailures(identifier: string) {
  await db.loginAttempt.deleteMany({ where: { key: `id:${identifier}` } });
}
