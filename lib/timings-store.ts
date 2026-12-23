import "server-only";
import { db } from "@/lib/db";
import { cleanTimings, TIMING_KEYS, type Timings } from "@/lib/timings";

const PREFIX = "timing."; // rows in Setting, apart from the booking rules
const CACHE_MS = 5_000;

// Read on every GPS report and page load, so keep it in memory for a few seconds. On globalThis (like lib/db.ts):
// pages and API routes get their own copy of this module, and saving must clear the cache for all of them.
const memory = globalThis as unknown as { gotiTimings?: { at: number; value: Timings } | null };

export async function getTimings(): Promise<Timings> {
  const cached = memory.gotiTimings;
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  const rows = await db.setting.findMany({ where: { key: { startsWith: PREFIX } } });
  const value = cleanTimings(Object.fromEntries(rows.map((r) => [r.key.slice(PREFIX.length), r.value])));
  memory.gotiTimings = { at: Date.now(), value };
  return value;
}

export async function saveTimings(values: Timings) {
  await db.$transaction(
    TIMING_KEYS.map((k) => {
      const value = String(values[k]);
      return db.setting.upsert({ where: { key: PREFIX + k }, create: { key: PREFIX + k, value }, update: { value } });
    }),
  );
  memory.gotiTimings = null;
}
