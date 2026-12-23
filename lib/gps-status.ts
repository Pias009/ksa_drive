// GPS health of one chauffeur's phone, judged against how often it should report.

export const GPS_PROBLEMS = ["BLOCKED", "NO_ANSWER", "NO_SIGNAL", "GPS_OFF", "UNSUPPORTED"] as const;
export type GpsProblem = (typeof GPS_PROBLEMS)[number];
export type GpsState = "WORKING" | "LATE" | "LOST" | "NEVER" | GpsProblem;

/** Less exact than this (metres) is only a rough area. */
export const ROUGH_GPS_M = 100;

export function gpsState(d: { gpsProblem: string | null; locAt: Date | null }, everySec: number, nowMs: number): GpsState {
  if (d.gpsProblem) return d.gpsProblem as GpsProblem;
  if (!d.locAt) return "NEVER";
  const age = (nowMs - d.locAt.getTime()) / 1000;
  if (age <= everySec * 2 + 10) return "WORKING"; // one missed report is normal
  return age <= everySec * 6 + 10 ? "LATE" : "LOST";
}

/** Live map: when a position is shown greyed out. */
export const staleAfterMs = (everySec: number) => Math.max(120, everySec * 3) * 1000;
