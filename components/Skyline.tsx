// Riyadh-inspired skyline (Kingdom Centre, Al Faisaliah, towers and palms) + a little car.

export function Skyline({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 1200 220" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden="true">
      <g fill="#D3EAE8">
        <rect x="40" y="150" width="50" height="70" rx="3" />
        <rect x="100" y="120" width="38" height="100" rx="3" />
        <rect x="150" y="160" width="70" height="60" rx="3" />
        <rect x="235" y="105" width="44" height="115" rx="3" />
        <rect x="290" y="140" width="56" height="80" rx="3" />
        <rect x="360" y="125" width="34" height="95" rx="3" />
        <rect x="540" y="135" width="48" height="85" rx="3" />
        <rect x="600" y="155" width="52" height="65" rx="3" />
        <rect x="760" y="130" width="46" height="90" rx="3" />
        <rect x="820" y="98" width="40" height="122" rx="3" />
        <rect x="875" y="150" width="70" height="70" rx="3" />
        <rect x="960" y="118" width="36" height="102" rx="3" />
        <rect x="1010" y="145" width="60" height="75" rx="3" />
        <rect x="1085" y="128" width="42" height="92" rx="3" />
        <rect x="1140" y="160" width="60" height="60" rx="3" />
      </g>
      <g fill="#A9D4D1">
        {/* Al Faisaliah */}
        <path d="M452 220 L480 52 L508 220 Z" />
        <line x1="480" y1="52" x2="480" y2="22" stroke="#A9D4D1" strokeWidth="3" />
        <circle cx="480" cy="104" r="11" fill="#6FB6B3" />
        {/* Kingdom Centre */}
        <path d="M668 220 L683 18 Q700 78 717 18 L732 220 Z" />
        <path d="M684 44 Q700 98 716 44" fill="none" stroke="#6FB6B3" strokeWidth="3" />
      </g>
      <g fill="#6FB6B3">
        <Palm x={20} />
        <Palm x={420} />
        <Palm x={640} />
        <Palm x={1110} />
      </g>
      <rect x="0" y="212" width="1200" height="8" fill="#0B6466" opacity="0.15" />
    </svg>
  );
}

function Palm({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <path d="M14 220 C 16 190, 12 172, 16 150" stroke="#6FB6B3" strokeWidth="4" fill="none" />
      <path d="M16 150 C 2 146, -8 152, -14 160 C -2 152, 8 152, 16 152 Z" />
      <path d="M16 150 C 30 144, 42 150, 46 158 C 36 152, 26 152, 16 152 Z" />
      <path d="M16 150 C 8 138, -2 136, -8 138 C 2 140, 10 144, 16 152 Z" />
      <path d="M16 150 C 24 136, 34 134, 40 136 C 30 140, 22 144, 16 152 Z" />
    </g>
  );
}

export function Car({ className = "", color = "#0B6466" }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 120 50" className={className} aria-hidden="true">
      <path d="M8 34 C 8 26, 14 24, 22 22 L 38 12 C 42 9, 46 8, 52 8 L 76 8 C 82 8, 86 10, 90 14 L 100 23 C 108 24, 114 27, 114 34 L 114 38 L 8 38 Z" fill={color} />
      <path d="M42 14 L 54 12 L 56 23 L 32 23 Z M 61 12 L 76 12 C 80 12, 83 14, 86 17 L 92 23 L 63 23 Z" fill="#E8F4F3" />
      <circle cx="32" cy="38" r="8" fill="#10292A" />
      <circle cx="32" cy="38" r="3.5" fill="#E8D9B5" />
      <circle cx="90" cy="38" r="8" fill="#10292A" />
      <circle cx="90" cy="38" r="3.5" fill="#E8D9B5" />
      <rect x="108" y="27" width="6" height="4" rx="1" fill="#FDE68A" />
    </svg>
  );
}
