import Link from "next/link";
import { StatusPill } from "@/components/ui";
import { RIDE_STATUS_LABEL, RIDE_STATUS_TONE, tripSize } from "@/lib/constants";
import { fmtDateTime, sar } from "@/lib/utils";

type Row = {
  id: string;
  status: string;
  createdAt: Date;
  finalFare: number | null;
  offeredFare: number;
  km: number;
  tripType?: string;
  minutes?: number;
  stops: { place: { nameEn: string } }[];
  other?: string | null;
};

/** Trip history list used by passengers, drivers and admin. */
export function RideTable({ rides, hrefBase, otherLabel }: { rides: Row[]; hrefBase: string; otherLabel?: string }) {
  if (rides.length === 0) return <p className="rounded-2xl border border-dashed border-line bg-white/60 px-4 py-10 text-center text-sm text-muted">No trips yet.</p>;
  return (
    <ul className="space-y-2">
      {rides.map((r) => (
        <li key={r.id}>
          <Link href={`${hrefBase}/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-white px-4 py-3 ring-1 ring-line hover:ring-brand-300">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">
                {r.stops[0]?.place.nameEn} → {r.stops[r.stops.length - 1]?.place.nameEn}
                {r.stops.length > 2 && <span className="text-muted"> · +{r.stops.length - 2} stop{r.stops.length > 3 ? "s" : ""}</span>}
              </p>
              <p className="text-xs text-muted">
                {fmtDateTime(r.createdAt)} · {r.tripType === "HOURLY" ? tripSize({ tripType: "HOURLY", km: r.km, minutes: r.minutes ?? 0 }) : `${r.km} km`}{otherLabel && r.other ? ` · ${otherLabel} ${r.other}` : ""}
              </p>
            </div>
            <span className="font-semibold">{sar(r.finalFare ?? r.offeredFare)}</span>
            <StatusPill status={r.status} label={RIDE_STATUS_LABEL[r.status]} tone={RIDE_STATUS_TONE[r.status]} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
