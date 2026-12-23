"use client";

import { useMemo, useState } from "react";
import { MapView, type MapPoint } from "@/components/map/MapView";
import type { Serialized } from "@/components/ride/types";
import { usePoll } from "@/components/usePoll";
import { useTimings } from "@/components/useTimings";
import { cutLine } from "@/lib/geo";
import type { LiveTrip } from "@/lib/live-trip";
import { cn, fmtDateTime, fmtTime } from "@/lib/utils";

const WATCHED = ["ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"];

/**
 * Trip map with the assigned car on it, plus speed, km left and arrival time under the map.
 * For the passenger and the admin panel. Before a chauffeur is assigned it is the plain route map.
 */
export function LiveTripMap({ rideId, status, points, showMe = false, mapClass, statsClass }: { rideId: string; status: string; points: MapPoint[]; showMe?: boolean; mapClass: string; statsClass?: string }) {
  const { ridePollSec } = useTimings();
  const watched = WATCHED.includes(status);
  const { data, error, line } = useLive(watched ? rideId : null, ridePollSec * 1000);
  const live = watched ? data : null;
  const car = live?.car ?? null;

  const alongKm = live?.route?.alongKm ?? 0;
  const ahead = useMemo(() => (line ? cutLine(line, alongKm).map((p) => [p.lat, p.lng] as [number, number]) : null), [line, alongKm]);

  return (
    <div>
      <MapView points={points} car={car} carLine={ahead} route stats={!car} live={showMe} theme="light" className={mapClass} />
      {watched && live && <LiveStats live={live} offline={Boolean(error)} className={statsClass ?? "mt-3"} />}
    </div>
  );
}

type Live = Serialized<LiveTrip>;
type Road = { v: number; line: { lat: number; lng: number }[] };

/** Polls the car. The road line is only sent when it changed (about once a minute), so the last one is kept here. */
function useLive(rideId: string | null, ms: number) {
  const [road, setRoad] = useState<Road | null>(null);
  const { data, error } = usePoll<Live>(rideId ? `/api/rides/${rideId}/live?v=${road?.v ?? 0}` : null, ms);
  const route = data?.route ?? null;
  if (route?.line && route.v !== road?.v) setRoad({ v: route.v, line: route.line.map(([lat, lng]) => ({ lat, lng })) });
  return { data, error, line: route && road?.v === route.v ? road.line : null };
}

function LiveStats({ live, offline, className }: { live: Live; offline: boolean; className?: string }) {
  const { car, left } = live;
  if (!car) {
    return <p className={cn("text-sm text-muted", className)}>{live.opensAt ? `You can follow the car here from ${fmtDateTime(live.opensAt)}, 2 hours before pickup, or as soon as your chauffeur sets off.` : "The car appears here as soon as the chauffeur's phone shares its location."}</p>;
  }
  const old = car.stale || offline;
  const arrived = live.status === "DRIVER_ARRIVED";
  return (
    <div className={className}>
      <dl className="grid grid-cols-3 divide-x divide-line rounded-2xl bg-white py-3 text-center ring-1 ring-line">
        <Stat label="Speed" value={car.speedKmh == null || old ? "–" : String(car.speedKmh)} unit="km/h" />
        <Stat label={live.to === "drop" ? "To drop-off" : "To pickup"} value={arrived ? "0" : left ? `${left.approx ? "~" : ""}${left.km}` : "–"} unit="km" />
        <Stat
          label={live.arriveAt ? "Arrives" : "Drive time"}
          value={arrived ? "Here" : live.arriveAt ? fmtTime(live.arriveAt) : left ? `${left.approx ? "~" : ""}${left.minutes}` : "–"}
          unit={live.arriveAt && left ? `in ${left.minutes} min` : left && !arrived ? "min" : ""}
        />
      </dl>
      <p className="mt-2 flex items-center gap-2 px-1 text-xs text-muted" aria-live="polite">
        <span className={cn("size-2 shrink-0 rounded-full", old ? "bg-stone-400" : "bg-emerald-500")} />
        {offline
          ? "Connection problem. Retrying…"
          : car.stale
            ? `No new position for ${Math.round(car.ageSec / 60)} min. The car is shown where it was last.`
            : live.busy
              ? "Live. The chauffeur is finishing another trip first."
              : "Live location of the car"}
      </p>
    </div>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="px-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums leading-tight sm:text-xl">{value}</dd>
      <dd className="text-xs text-muted">{unit || "\u00a0"}</dd>
    </div>
  );
}
