import { bearing, type LatLng } from "@/lib/geo";
import { ahead, along, metresBetween, RoadLock, walk, type Segment } from "@/lib/road-match";

// Moves one car on a live map between the phone's reports: it drives on along its road at the reported speed and is
// corrected gently towards each new position, so GPS errors and a slow connection don't show as jumps or stops.
// Used by the admin live map and the trip map.

export type CarReport = {
  pos: LatLng;
  /** km/h */
  speed: number | null;
  heading: number | null;
  /** when the server received it (ms): tells a new report from a repeated one */
  at: number | null;
  /** how old it was when it reached this page */
  seconds: number | null;
  stale: boolean;
  /** metres */
  accuracy?: number | null;
};

/** km/h above which the reported direction can be trusted */
export const DRIVING = 6;
/** without a new report the car keeps its speed for this long (seconds) ... */
const FULL_S = 5;
/** ... and then rolls out over this long, instead of stopping dead */
const FADE_S = 4;
/** how gently the car is corrected towards its reported position (seconds) */
const CORRECT_S = 3;
/** being ahead by less than this is just GPS error */
const OVERSHOOT_M = 7;
/** further off than GPS error explains: catch up quickly */
const CATCH_UP_M = 30;
/** a standing car isn't moved for GPS drift smaller than this */
const DRIFT_M = 12;
/** further than this between two reports: jump, don't glide across the city */
const JUMP_M = 600;

const turn = (from: number, to: number) => ((to - from + 540) % 360) - 180;

/** Share of its speed a car still has `lead` seconds after its position was measured. */
const rate = (lead: number) => Math.max(0, Math.min(1, 1 - (lead - FULL_S) / FADE_S));
/** Seconds of driving at full speed that covers the same distance as `lead` seconds with the roll-out. */
function driven(lead: number) {
  const fade = Math.max(0, Math.min(FADE_S, lead - FULL_S));
  return Math.min(lead, FULL_S) + fade - (fade * fade) / (2 * FADE_S);
}

export class CarTrack {
  /** where to draw the car */
  now: LatLng;
  heading: number;
  /** road pieces around the car; set again as the map loads more */
  roads: Segment[];
  /** where the car is before it is put on the road */
  p: LatLng;
  private report: CarReport;
  private startMs: number;
  private headingKnown: boolean;
  private lock = new RoadLock();
  /** from p to the road; eased, so changing roads is never a jump */
  private off: LatLng = { lat: 0, lng: 0 };
  /** the road ahead of the reported position */
  private way: LatLng[] = [];
  private wayM = 0;

  constructor(report: CarReport, roads: Segment[], nowMs: number) {
    this.report = report;
    this.roads = roads;
    this.startMs = nowMs;
    this.headingKnown = report.heading != null;
    this.heading = report.heading ?? 0;
    this.plan();
    this.p = this.goal(nowMs);
    const spot = this.onRoad(0, nowMs);
    this.now = spot?.pos ?? this.p;
    if (spot) {
      this.off = { lat: spot.pos.lat - this.p.lat, lng: spot.pos.lng - this.p.lng };
      this.heading = spot.heading;
      this.headingKnown = true;
    }
  }

  private get speed() {
    return this.report.stale ? 0 : (this.report.speed ?? 0);
  }

  private lead(nowMs: number) {
    return (this.report.seconds ?? 0) + (nowMs - this.startMs) / 1000;
  }

  private plan() {
    const { pos, heading } = this.report;
    this.wayM = (this.speed / 3.6) * driven(Infinity);
    this.way = this.speed > DRIVING && heading != null ? walk(pos, heading, this.wayM, this.roads) : [];
  }

  /** Where the car should be by now. */
  private goal(nowMs: number): LatLng {
    const { pos } = this.report;
    if (this.way.length < 2) return pos;
    const to = along(this.way, (this.speed / 3.6) * driven(this.lead(nowMs)));
    return { lat: pos.lat + to.lat - this.way[0].lat, lng: pos.lng + to.lng - this.way[0].lng };
  }

  /** The reported direction, turned along with the road since then. */
  private course(nowMs: number): number | null {
    const { heading } = this.report;
    if (heading == null || this.way.length < 2) return heading;
    const metres = (this.speed / 3.6) * driven(this.lead(nowMs));
    const dir = (m: number) => bearing(along(this.way, m), along(this.way, m + 2));
    return (heading + turn(dir(0), dir(Math.min(metres, this.wayM - 2))) + 360) % 360;
  }

  private onRoad(dt: number, nowMs: number) {
    const driving = this.speed > DRIVING;
    // a standing car keeps the direction it came from: that is what tells the two sides of a road apart
    const heading = (driving ? this.course(nowMs) : null) ?? (this.headingKnown ? this.heading : null);
    return this.lock.follow(this.p, heading, this.roads, { driving, dt: Math.min(dt, 1), accuracy: this.report.accuracy });
  }

  update(report: CarReport, nowMs: number) {
    const fresh = report.at !== this.report.at || report.at == null;
    const parked = (report.speed ?? 0) < 1 && (this.report.speed ?? 0) < 1 && metresBetween(this.report.pos, report.pos) < DRIFT_M;
    this.report = fresh ? { ...report, pos: parked ? this.report.pos : report.pos } : { ...report, pos: this.report.pos, seconds: this.report.seconds };
    if (!fresh) return;
    this.startMs = nowMs;
    if (report.heading != null && !this.headingKnown) {
      this.heading = report.heading;
      this.headingKnown = true;
    }
    this.plan();
    const goal = this.goal(nowMs);
    if (metresBetween(this.p, goal) > JUMP_M) this.p = goal;
  }

  /** Advances the car by `dt` seconds. Returns whether it is still moving. */
  step(nowMs: number, dt: number): boolean {
    const speed = this.speed;
    const driving = speed > DRIVING;
    const pace = rate(this.lead(nowMs));
    const rolling = driving && pace > 0;
    const goal = this.goal(nowMs);
    const error = metresBetween(this.p, goal);
    if (dt > 2) this.p = goal; // the tab was hidden
    else if (rolling) {
      // drawn ahead of the phone (it is braking): slow down instead of rolling back later
      const early = error > OVERSHOOT_M && Math.abs(turn(this.heading, bearing(this.p, goal))) > 90 ? error - OVERSHOOT_M : 0;
      // in the phone's own direction: along the drawn road, a wrong road would seem right
      this.p = ahead(this.p, this.course(nowMs) ?? this.heading, (speed / 3.6) * dt * pace * Math.max(0.1, 1 - early / 12));
    }
    const hold = !driving && error < DRIFT_M;
    if (!hold) {
      const pull = 1 - Math.exp(-dt / (rolling && error < CATCH_UP_M ? CORRECT_S : 0.8));
      this.p = { lat: this.p.lat + (goal.lat - this.p.lat) * pull, lng: this.p.lng + (goal.lng - this.p.lng) * pull };
    }

    const p = this.p;
    const spot = this.onRoad(dt, nowMs);
    const ease = 1 - Math.exp(-dt / 0.25); // same smoothness at any frame rate
    const want = spot ? { lat: spot.pos.lat - p.lat, lng: spot.pos.lng - p.lng } : { lat: 0, lng: 0 };
    this.off = { lat: this.off.lat + (want.lat - this.off.lat) * ease, lng: this.off.lng + (want.lng - this.off.lng) * ease };
    this.now = { lat: p.lat + this.off.lat, lng: p.lng + this.off.lng };
    const left = turn(this.heading, spot?.heading ?? this.report.heading ?? this.heading);
    this.heading = (this.heading + left * ease + 360) % 360;
    return rolling || (!hold && metresBetween(p, goal) > 0.3) || Math.abs(left) > 0.5 || Math.abs(want.lat - this.off.lat) + Math.abs(want.lng - this.off.lng) > 1e-6;
  }

  /** Where the car will be `seconds` from now, for a camera on its way there. */
  ahead(seconds: number): LatLng {
    return this.speed > DRIVING ? along(walk(this.now, this.heading, (this.speed / 3.6) * seconds, this.roads), (this.speed / 3.6) * seconds) : this.now;
  }
}
