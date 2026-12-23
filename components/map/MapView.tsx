"use client";

import dynamic from "next/dynamic";
import type { MapProps } from "@/components/map/MapLibreMap";

export type { LiveCar, MapPoint, RouteInfo } from "@/components/map/MapLibreMap";

const VectorMap = dynamic(() => import("@/components/map/MapLibreMap").then((m) => m.MapLibreMap), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-[#17191b]" />,
});

/** Client-only map (MapLibre needs the browser and WebGL). */
export function MapView({ className = "", ...props }: MapProps) {
  return (
    <div className={className || "relative"}>
      <VectorMap {...props} className="h-full w-full" />
    </div>
  );
}
