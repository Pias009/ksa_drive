import { bearing, haversineKm, type LatLng } from "@/lib/geo";

// Which road a moving car is on. GPS is off by 5 to 15 m, about the gap between a road and its service road or its
// other direction, so the nearest road alone keeps changing. Instead, every road the car could be on is followed at the
// same time (at a fork: each branch) and scored over the last seconds. The car is drawn on another one only once that has
// clearly fitted better.

/** A straight piece of road. `route`: part of the planned route, so more likely. */
export type Segment = { a: LatLng; b: LatLng; heading: number; oneway: boolean; route?: boolean };
export type Spot = { pos: LatLng; heading: number; seg: Segment };
type Match = Spot & { cost: number; off: number };

const M_PER_DEG = 111_320;
/** GPS is rarely further off than this; beyond it the car really is off the mapped roads (e.g. a large car park) */
export const MAX_M = 90;
/** metres that a road pointing one degree away from the driving direction counts as further off */
const M_PER_DEGREE_OFF = 0.5;
/** driving against a one-way road: only when there is nothing else */
const WRONG_WAY_M = 60;
const ROUTE_BONUS_M = 8;
/** ends of road pieces this close together are joined */
const JOINT_M = 3;
/** a road that bends more than this in one place is a turn into another road */
const MAX_BEND_DEG = 75;
/** sharper than this isn't driven without turning round */
const MAX_TURN_DEG = 130;
/** scores look back about this long (seconds) */
const MEMORY_S = 8;
/** roads this far apart are clearly two different ones on screen */
const APART_M = 15;
/** how much better (metres × seconds) a road must have fitted before the car is drawn on it */
const MARGIN = 15;
/**
 * Extra against a road the car can't have reached by driving, as far as the map knows: usually just a GPS error. The branches
 * of a fork start without it. It grows while the car's own road fits better and shrinks while the other one does.
 */
const UNCONNECTED = 60;
const MATCH_EVERY_S = 0.1;
const MAX_ROADS = 12;

const angle = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
export const metresBetween = (a: LatLng, b: LatLng) => haversineKm(a, b) * 1000;

/** The point `metres` ahead of p. */
export function ahead(p: LatLng, heading: number, metres: number): LatLng {
  const r = (heading * Math.PI) / 180;
  return { lat: p.lat + (Math.cos(r) * metres) / M_PER_DEG, lng: p.lng + (Math.sin(r) * metres) / (M_PER_DEG * Math.cos((p.lat * Math.PI) / 180)) };
}

/** A line of points as road pieces driven from start to end. */
export function toSegments(line: LatLng[]): Segment[] {
  return line.slice(1).map((b, i) => ({ a: line[i], b, heading: bearing(line[i], b), oneway: true, route: true }));
}

/** Pieces around a point, so searching them every frame stays cheap. */
export function segmentsNear(segments: Segment[], p: LatLng, metres = MAX_M * 2): Segment[] {
  const dLat = metres / M_PER_DEG;
  const dLng = dLat / Math.cos((p.lat * Math.PI) / 180);
  return segments.filter(
    ({ a, b }) => Math.min(a.lat, b.lat) < p.lat + dLat && Math.max(a.lat, b.lat) > p.lat - dLat && Math.min(a.lng, b.lng) < p.lng + dLng && Math.max(a.lng, b.lng) > p.lng - dLng,
  );
}

/** Nearest point of a piece to p: how far along it (0 to 1), and how far away in metres. */
function nearest(p: LatLng, s: Segment) {
  const kx = M_PER_DEG * Math.cos((p.lat * Math.PI) / 180);
  const ax = (s.a.lng - p.lng) * kx;
  const ay = (s.a.lat - p.lat) * M_PER_DEG;
  const dx = (s.b.lng - s.a.lng) * kx;
  const dy = (s.b.lat - s.a.lat) * M_PER_DEG;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  return { t, metres: Math.hypot(ax + dx * t, ay + dy * t), length: Math.sqrt(len2) };
}

const pointOn = (s: Segment, t: number): LatLng => ({ lat: s.a.lat + (s.b.lat - s.a.lat) * t, lng: s.a.lng + (s.b.lng - s.a.lng) * t });

/** The direction a piece is driven in by a car going `heading`. */
const directionOf = (s: Segment, heading: number | null) => (heading != null && !s.oneway && angle(heading, s.heading) > 90 ? (s.heading + 180) % 360 : s.heading);

/** How badly a road fits, in metres. */
const costOf = (s: Segment, metres: number, off: number) => metres + off * M_PER_DEGREE_OFF + (off > 100 ? WRONG_WAY_M : 0) - (s.route ? ROUTE_BONUS_M : 0);

function match(p: LatLng, heading: number | null, seg: Segment, dir: number): Match {
  const { t, metres } = nearest(p, seg);
  const off = heading == null ? 0 : angle(heading, dir);
  return { seg, pos: pointOn(seg, t), heading: dir, off, cost: costOf(seg, metres, off) };
}

/** The road that fits best, wherever the car was before. */
function best(p: LatLng, heading: number | null, segments: Segment[]): Match | null {
  let found: Match | null = null;
  for (const seg of segments) {
    if (nearest(p, seg).metres > MAX_M) continue;
    const m = match(p, heading, seg, directionOf(seg, heading));
    if (!found || m.cost < found.cost) found = m;
  }
  return found;
}

/** The piece of road that goes on from the end of another one, straightest first. */
function onward(end: LatLng, heading: number, segments: Segment[], seen: Set<Segment>): { seg: Segment; heading: number } | null {
  let found: { seg: Segment; heading: number } | null = null;
  let least = MAX_BEND_DEG;
  for (const seg of segments) {
    if (seen.has(seg)) continue;
    const { t, metres, length } = nearest(end, seg);
    if (metres > JOINT_M) continue;
    const dir = directionOf(seg, heading);
    const left = (dir === seg.heading ? 1 - t : t) * length;
    const bend = angle(heading, dir);
    if (left > 0.5 && bend < least) {
      least = bend;
      found = { seg, heading: dir };
    }
  }
  return found;
}

const endOf = (s: Segment, heading: number) => (heading === s.heading ? s.b : s.a);

/** A road the car may be on. `score`: how badly it fitted lately; `extra`: added to that for being unlikely. */
type Track = Spot & { score: number; extra: number };

/** Keeps one car on its road. */
export class RoadLock {
  private current: Track | null = null;
  private others: Track[] = [];
  private waited = 0;
  private driven = false;

  get spot(): Spot | null {
    return this.current;
  }

  /** Moves a track to the place nearest to p, on along its road where that continues. False when the road is gone from the map. */
  private advance(t: Track, p: LatLng, segments: Segment[]): boolean {
    let { seg, heading: dir } = t;
    const seen = new Set<Segment>();
    if (!segments.includes(seg)) {
      // the map loaded its roads again: find the same road in the new ones
      const again = onward(t.pos, dir, segments, seen);
      if (!again) return false;
      ({ seg, heading: dir } = again);
    }
    for (let i = 0; i < 20; i++) {
      const at = nearest(p, seg).t;
      if ((dir === seg.heading ? at : 1 - at) < 1) break;
      seen.add(seg);
      const next = onward(endOf(seg, dir), dir, segments, seen);
      if (!next) break;
      ({ seg, heading: dir } = next);
    }
    const near = nearest(p, seg);
    t.seg = seg;
    t.heading = dir;
    t.pos = pointOn(seg, near.t);
    return near.metres <= MAX_M;
  }

  /**
   * The car's place on the road, null when no road is near. `dt`: seconds since the last call; `accuracy`: of the GPS,
   * in metres (a poor one has to speak for another road for longer).
   */
  follow(p: LatLng, heading: number | null, segments: Segment[], { driving, dt, accuracy }: { driving: boolean; dt: number; accuracy?: number | null }): Spot | null {
    if (this.current && !this.advance(this.current, p, segments)) this.current = null;
    // a road chosen while standing was a guess: choose again now that the direction is known
    if (driving && !this.driven) {
      this.driven = true;
      this.current = null;
    }
    if (!this.current) {
      // the first position may well be off: every road near starts equal
      const [start, ...rest] = segments
        .filter((s) => nearest(p, s).metres <= MAX_M)
        .map((s) => ({ ...match(p, heading, s, directionOf(s, heading)), score: 0, extra: 0 }))
        .sort((a, b) => a.cost - b.cost);
      this.others = rest.slice(0, MAX_ROADS);
      return (this.current = start ?? null);
    }
    // standing still says nothing about the road: the position only wanders
    if (!driving) return this.current;
    this.waited += dt;
    if (this.waited < MATCH_EVERY_S) return this.current;
    const passed = this.waited;
    this.waited = 0;

    const tracks = [this.current, ...this.others.filter((t) => this.advance(t, p, segments))];
    const known = new Set(tracks.map((t) => t.seg));
    for (const t of [...tracks]) {
      for (const seg of segments) {
        if (known.has(seg)) continue;
        const at = nearest(t.pos, seg);
        const dir = directionOf(seg, t.heading);
        // only roads that leave from here
        if (at.metres > JOINT_M || angle(t.heading, dir) > MAX_TURN_DEG || (dir === seg.heading ? 1 - at.t : at.t) * at.length < 0.5) continue;
        known.add(seg);
        tracks.push({ ...match(p, heading, seg, dir), score: t.score, extra: t.extra });
      }
    }
    const lowest = Math.min(...tracks.map((t) => t.score));
    const nearby = best(p, heading, segments);
    if (nearby && !tracks.some((t) => t.seg === nearby.seg && t.heading === nearby.heading)) tracks.push({ ...nearby, score: lowest, extra: UNCONNECTED });

    const fade = Math.exp(-passed / MEMORY_S);
    const own = match(p, heading, this.current.seg, this.current.heading).cost;
    for (const t of tracks) {
      const { cost } = match(p, heading, t.seg, t.heading);
      t.score = t.score * fade + cost * passed;
      if (t !== this.current) t.extra = Math.max(0, Math.min(UNCONNECTED, t.extra + (cost - own) * passed));
    }
    const total = (t: Track) => t.score + t.extra;
    // two tracks that have come together on one road are the same from here on
    const kept: Track[] = [this.current];
    for (const t of tracks.filter((t) => t !== this.current).sort((a, b) => total(a) - total(b))) {
      if (kept.length < MAX_ROADS && !kept.some((k) => k.seg === t.seg && k.heading === t.heading)) kept.push(t);
    }
    const first = kept.reduce((a, b) => (total(b) < total(a) ? b : a));
    const strict = Math.min(3, Math.max(1, (accuracy ?? 0) / 10));
    // right after a fork the branches are still side by side: changing over isn't visible yet
    const apart = Math.min(1, metresBetween(first.pos, this.current.pos) / APART_M);
    if (first !== this.current && first.score + (first.extra + MARGIN * apart) * strict < this.current.score) {
      // seen from the new road, the old one is a road like any other
      for (const t of kept) if (t !== first) t.extra = Math.max(t.extra, first.extra);
      this.current.extra = UNCONNECTED;
      first.extra = 0;
      this.current = first;
    }
    this.others = kept.filter((t) => t !== this.current);
    return this.current;
  }
}

/** The way ahead along the road from a point, `metres` long. Follows bends; straight on where the map has no road. */
export function walk(p: LatLng, heading: number, metres: number, segments: Segment[]): LatLng[] {
  const start = best(p, heading, segments);
  if (!start) return [p, ahead(p, heading, metres)];
  const out = [start.pos];
  let { seg, heading: dir } = start;
  let left = metres;
  const seen = new Set<Segment>();
  for (let i = 0; i < 200; i++) {
    const at = out[out.length - 1];
    const end = endOf(seg, dir);
    const length = metresBetween(at, end);
    if (length >= left) {
      out.push(ahead(at, bearing(at, end), left));
      return out;
    }
    if (length > 0.1) out.push(end);
    left -= length;
    seen.add(seg);
    const next = onward(end, dir, segments, seen);
    if (!next) break;
    ({ seg, heading: dir } = next);
  }
  out.push(ahead(out[out.length - 1], dir, left));
  return out;
}

/** The point `metres` along a line. */
export function along(line: LatLng[], metres: number): LatLng {
  let left = metres;
  for (let i = 1; i < line.length; i++) {
    const len = metresBetween(line[i - 1], line[i]);
    if (len > 0 && left <= len) {
      const t = left / len;
      return { lat: line[i - 1].lat + (line[i].lat - line[i - 1].lat) * t, lng: line[i - 1].lng + (line[i].lng - line[i - 1].lng) * t };
    }
    left -= len;
  }
  return line[line.length - 1];
}
