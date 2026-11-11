import { Icon } from "@/components/icons";
import { arrivalMode } from "@/lib/constants";
import { cn, fmtDateTime } from "@/lib/utils";

type Arrival = { mode: string; ref: string | null; at: Date | string | null; info: string | null };

/**
 * "Arriving by flight SV 1022 · 14:30 · T1 Gate 4" so the driver knows where and when
 * to meet the passenger. Renders nothing when the passenger didn't add arrival details.
 */
export function ArrivalCard({ arrival, className }: { arrival: Arrival | null | undefined; className?: string }) {
  const m = arrivalMode(arrival?.mode);
  if (!arrival || !m) return null;
  return (
    <div className={cn("flex items-start gap-3 rounded-xl bg-sky-50 px-3 py-2.5 text-sky-950 ring-1 ring-sky-200", className)}>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sky-600 text-white"><Icon name={m.icon} size={18} /></span>
      <div className="min-w-0 text-sm">
        <p className="font-semibold">
          Arriving by {m.label.toLowerCase()}
          {arrival.ref ? <span className="ml-1 font-mono">{arrival.ref}</span> : null}
        </p>
        <p className="text-xs text-sky-900/80">
          {arrival.at ? `Lands / arrives ${fmtDateTime(arrival.at)}` : "Arrival time not given"}
          {arrival.info ? ` · Meet at: ${arrival.info}` : ""}
        </p>
      </div>
    </div>
  );
}
