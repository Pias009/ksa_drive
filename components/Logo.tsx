// "On the go" logo recreated as SVG: teal circle with a winding road ending in an arrow.

export function LogoMark({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-hidden="true">
      <circle cx="50" cy="50" r="48" fill="#0B6466" />
      <RoadPaths />
    </svg>
  );
}

export function RoadPaths({ animated = false }: { animated?: boolean }) {
  return (
    <g fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
      <path
        className={animated ? "intro-road" : undefined}
        d="M14 84 C 34 78, 52 70, 50 60 C 48 50, 30 50, 32 40 C 34 28, 56 26, 74 26"
        strokeWidth="9"
      />
      <path
        className={animated ? "intro-road" : undefined}
        d="M14 84 C 34 78, 52 70, 50 60 C 48 50, 30 50, 32 40 C 34 28, 56 26, 74 26"
        stroke="#0B6466"
        strokeWidth="2.2"
        strokeDasharray={animated ? undefined : "0"}
      />
      <path
        className={animated ? "intro-arrow" : undefined}
        d="M72 18 L86 26 L72 34 Z"
        fill="#fff"
        stroke="#fff"
        strokeWidth="2"
      />
    </g>
  );
}

/** Horizontal lockup used in headers. */
export function Logo({ className = "", light = false }: { className?: string; light?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark size={34} />
      <span className={`text-xl font-semibold tracking-tight leading-none ${light ? "text-white" : "text-brand-600"}`}>
        on the go
      </span>
    </span>
  );
}

/** Stacked lockup like the original logo: circle as the "o", then "n", "the", "go". */
export function LogoStacked({ animated = false, className = "" }: { animated?: boolean; className?: string }) {
  const w = (delay: string) => (animated ? { className: "intro-word", style: { animationDelay: delay } } : {});
  return (
    <svg viewBox="0 0 230 300" className={className} role="img" aria-label="On the go">
      <g className={animated ? "intro-circle" : undefined}>
        <circle cx="62" cy="62" r="56" fill="#0B6466" />
      </g>
      <g transform="translate(6 6) scale(1.12)">
        <RoadPaths animated={animated} />
      </g>
      <g fill="#0B6466" fontFamily="var(--font-outfit), sans-serif" fontWeight="500">
        <text x="122" y="112" fontSize="128" {...w("1.9s")}>n</text>
        <text x="132" y="178" fontSize="56" {...w("2.15s")}>the</text>
        <text x="20" y="282" fontSize="128" {...w("2.4s")}>go</text>
      </g>
    </svg>
  );
}
