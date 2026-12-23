/** below this (km/h) GPS speed is noise from a standing phone */
const STANDING_KMH = 2.5;
/** smoothing time in seconds: steady reading, still quick to follow braking */
const TAU_S = 1.5;
/** clearly braking: follow faster, so the reading doesn't lag behind a stop */
const BRAKING_TAU_S = 0.5;

/** Turns jumpy GPS speeds into a steady one: drops single spikes (middle of the last 3), then smooths. km/h in and out. */
export class SpeedFilter {
  private recent: number[] = [];
  private at = 0;
  value = 0;

  add(kmh: number, atMs: number): number {
    const dt = (atMs - this.at) / 1000;
    if (dt > 5) this.recent = []; // after a gap, old readings say nothing
    this.recent = [...this.recent, kmh].slice(-3);
    const mid = [...this.recent].sort((a, b) => a - b)[Math.floor((this.recent.length - 1) / 2)];
    if (mid < STANDING_KMH) this.value = 0;
    else if (dt > 5) this.value = mid;
    else this.value += (mid - this.value) * (1 - Math.exp(-Math.max(0, dt) / (mid < this.value * 0.8 ? BRAKING_TAU_S : TAU_S)));
    this.at = atMs;
    return this.value;
  }
}
