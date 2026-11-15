export function sar(n: number | null | undefined) {
  if (n == null) return "–";
  return `SAR ${Number.isInteger(n) ? n : n.toFixed(2)}`;
}

export function cn(...parts: (string | number | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export function timeAgo(date: Date | string) {
  const d = typeof date === "string" ? new Date(date) : date;
  const s = Math.max(0, Math.round((Date.now() - d.getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

export function fmtDateTime(date: Date | string | null | undefined) {
  if (!date) return "–";
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleString("en-GB", {
    timeZone: "Asia/Riyadh",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "3:45 PM" in Saudi time. */
export function fmtTime(date: Date | string | null | undefined) {
  if (!date) return "–";
  return new Date(date).toLocaleTimeString("en-US", { timeZone: "Asia/Riyadh", hour: "numeric", minute: "2-digit" });
}

export function fmtDate(date: Date | string | null | undefined) {
  if (!date) return "–";
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("en-GB", { timeZone: "Asia/Riyadh", day: "2-digit", month: "short", year: "numeric" });
}

/** Normalize Saudi mobile to +9665XXXXXXXX, or null if invalid. */
export function normalizeSaudiPhone(raw: string): string | null {
  const digits = raw.replace(/[^\d]/g, "");
  let local = digits;
  if (local.startsWith("00966")) local = local.slice(5);
  else if (local.startsWith("966")) local = local.slice(3);
  if (local.startsWith("0")) local = local.slice(1);
  if (!/^5\d{8}$/.test(local)) return null;
  return `+966${local}`;
}

export function whatsappLink(phone: string) {
  return `https://wa.me/${phone.replace(/[^\d]/g, "")}`;
}

export function parseJSON<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

/** Current time in ms (request time on the server). */
export const nowMs = () => Date.now();

/** Midnight today in Saudi time (UTC+3), as a Date. */
export function ksaStartOfDay(ms = Date.now()) {
  const d = new Date(ms + 3 * 3600_000);
  d.setUTCHours(0, 0, 0, 0);
  return new Date(d.getTime() - 3 * 3600_000);
}

/** Booking lead time as words: 10 → "10 min", 60 → "1 hour", 1440 → "1 day". */
export function leadLabel(min: number) {
  if (min >= 1440 && min % 1440 === 0) return `${min / 1440} day${min > 1440 ? "s" : ""}`;
  if (min >= 60 && min % 60 === 0) return `${min / 60} hour${min > 60 ? "s" : ""}`;
  return `${min} min`;
}
