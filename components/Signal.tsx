import { signalOf } from "@/lib/signal";

/** Phone-style signal bars with the network delay in ms. */
export function Signal({ ms, className = "" }: { ms: number | null; className?: string }) {
  const s = signalOf(ms);
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap tabular-nums ${className}`} title={`Network: ${s.label}`}>
      <svg viewBox="0 0 16 12" width="16" height="12" role="img" aria-label={`${s.label} network`}>
        {[1, 2, 3, 4].map((n) => (
          <rect key={n} x={(n - 1) * 4} y={12 - n * 3} width="3" height={n * 3} rx="0.8" fill={n <= s.bars ? s.color : "#a8a29e55"} />
        ))}
      </svg>
      {ms == null ? "No signal" : `${ms} ms`}
    </span>
  );
}
