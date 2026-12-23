/** Connection quality from the network round trip in ms (null = no connection): 0 to 4 bars. */
export function signalOf(ms: number | null): { bars: 0 | 1 | 2 | 3 | 4; label: string; color: string } {
  if (ms == null) return { bars: 0, label: "No signal", color: "#a8a29e" };
  if (ms < 150) return { bars: 4, label: "Excellent", color: "#10b981" };
  if (ms < 300) return { bars: 3, label: "Good", color: "#10b981" };
  if (ms < 600) return { bars: 2, label: "Fair", color: "#f59e0b" };
  return { bars: 1, label: "Weak", color: "#f43f5e" };
}

/** Typical round trip over the last few requests, so one slow request doesn't make the bars jump. */
export class PingMeter {
  private recent: number[] = [];

  /** total time of a request, minus the time the server says it spent working */
  add(totalMs: number, serverMs: unknown): number {
    this.recent = [...this.recent, Math.max(1, totalMs - (typeof serverMs === "number" ? serverMs : 0))].slice(-5);
    return this.value!;
  }

  get value(): number | null {
    if (!this.recent.length) return null;
    return Math.round([...this.recent].sort((a, b) => a - b)[Math.floor((this.recent.length - 1) / 2)]);
  }
}
