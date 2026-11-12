import "server-only";

/**
 * Public OSRM routing servers (free, rate-limited, and they fail now and then), tried in turn.
 * For production, point OSRM_URL at your own OSRM instance; it is tried first.
 */
const SERVERS = [process.env.OSRM_URL, "https://router.project-osrm.org", "https://routing.openstreetmap.de/routed-car"].filter(Boolean) as string[];

/**
 * GET `<server><path>` as JSON from the first server that answers with OSRM code "Ok".
 * `path` is e.g. "/route/v1/driving/46.6,24.7;46.7,24.8?overview=full". Returns null if all fail.
 */
export async function osrmGet<T extends { code?: string }>(path: string): Promise<T | null> {
  for (const base of SERVERS) {
    try {
      const res = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "goti-ride-app" } });
      if (!res.ok) throw new Error(`${base} ${res.status}`);
      const json = (await res.json()) as T;
      if (json.code !== "Ok") throw new Error(`${base} ${json.code}`);
      return json;
    } catch (e) {
      if (process.env.NODE_ENV !== "production") console.warn("osrm:", e instanceof Error ? e.message : e);
    }
  }
  return null;
}
