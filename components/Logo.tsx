// goti.site logo as SVG: teal circle with a winding road ending in an arrow.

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
        goti<span className={light ? "text-white/70" : "text-brand-400"}>.site</span>
      </span>
    </span>
  );
}

/** Stacked lockup: road mark on top, "goti" wordmark, ".site" below. */
export function LogoStacked({ animated = false, className = "" }: { animated?: boolean; className?: string }) {
  const w = (delay: string) => (animated ? { className: "intro-word", style: { animationDelay: delay } } : {});
  return (
    <svg viewBox="0 0 260 270" className={className} role="img" aria-label="goti.site">
      <g className={animated ? "intro-circle" : undefined}>
        <circle cx="130" cy="66" r="60" fill="#0B6466" />
      </g>
      <g transform="translate(67.5 3.5) scale(1.25)">
        <RoadPaths animated={animated} />
      </g>
      <g fill="#0B6466" fontFamily="var(--font-outfit), sans-serif" fontWeight="600" textAnchor="middle">
        <text x="130" y="210" fontSize="96" letterSpacing="-2" {...w("1.9s")}>goti</text>
        <text x="130" y="256" fontSize="38" fontWeight="500" opacity="0.7" {...w("2.3s")}>.site</text>
      </g>
    </svg>
  );
}
