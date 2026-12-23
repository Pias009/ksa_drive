// The dial floating above each car on the live map. Plain DOM, because map markers live outside React.

import { signalOf } from "@/lib/signal";

const MAX = 180;
/** the dial's arc: 240°, open at the bottom */
const ARC = 240;
const R = 25;
const FULL = 2 * Math.PI * R;
const SWEEP = (FULL * ARC) / 360;

const TEMPLATE = `
<div style="position:relative;width:64px;height:64px;border-radius:50%;background:radial-gradient(circle at 50% 35%,#334155,#0b1220 75%);box-shadow:0 4px 12px rgb(0 0 0/.35),inset 0 0 0 2px #475569">
  <svg viewBox="0 0 64 64" width="64" height="64" style="position:absolute;inset:0" aria-hidden="true">
    <g transform="rotate(150 32 32)" fill="none" stroke-width="4" stroke-linecap="round">
      <circle cx="32" cy="32" r="${R}" stroke="#ffffff26" stroke-dasharray="${SWEEP} ${FULL}"/>
      <circle data-arc cx="32" cy="32" r="${R}" stroke-dasharray="0 ${FULL}" style="transition:stroke-dasharray .3s linear,stroke .4s"/>
    </g>
    <line data-needle x1="32" y1="10" x2="32" y2="15.5" stroke="#fff" stroke-width="2.5" stroke-linecap="round" style="transform-origin:32px 32px;transition:transform .3s linear"/>
  </svg>
  <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;line-height:1">
    <span data-speed style="font-size:19px;font-weight:700;font-variant-numeric:tabular-nums"></span>
    <span style="margin-top:2px;font-size:8px;color:#cbd5e1">km/h</span>
  </div>
</div>
<div style="margin-top:3px;display:flex;align-items:center;gap:5px;white-space:nowrap;border-radius:999px;background:#0b1220e6;padding:2px 8px;font-size:11px;font-weight:600;color:#fff">
  <span data-name style="max-width:80px;overflow:hidden;text-overflow:ellipsis"></span>
  <svg viewBox="0 0 16 12" width="13" height="10" aria-hidden="true">${[1, 2, 3, 4].map((n) => `<rect data-bar x="${(n - 1) * 4}" y="${12 - n * 3}" width="3" height="${n * 3}" rx=".8"/>`).join("")}</svg>
  <span data-ms style="font-size:10px;font-weight:500;color:#cbd5e1;font-variant-numeric:tabular-nums"></span>
</div>`;

export function createSpeedometer() {
  const el = document.createElement("div");
  el.style.cssText = "display:flex;flex-direction:column;align-items:center;pointer-events:none";
  el.innerHTML = TEMPLATE; // fixed markup only; names go in through textContent
  const part = <T extends Element>(k: string) => el.querySelector<T>(`[data-${k}]`)!;
  const arc = part<SVGCircleElement>("arc");
  const needle = part<SVGLineElement>("needle");
  const number = part<HTMLElement>("speed");
  const label = part<HTMLElement>("name");
  const delay = part<HTMLElement>("ms");
  const bars = [...el.querySelectorAll<SVGRectElement>("[data-bar]")];
  let written: number | null | undefined;
  return {
    el,
    info(name: string, netMs: number | null, silent: boolean) {
      const s = signalOf(netMs);
      label.textContent = name;
      bars.forEach((b, i) => b.setAttribute("fill", i < s.bars ? s.color : "#ffffff40"));
      delay.textContent = netMs != null ? `${netMs} ms` : silent ? "no signal" : "";
    },
    /** km/h, or null when unknown. Called every frame; the number changes only once the speed really has. */
    speed(v: number | null) {
      if (v === written || (v != null && written != null && Math.abs(v - written) < 0.7 && !(v === 0))) return;
      const n = v == null ? null : Math.round(v);
      if (n === written) return;
      written = n;
      const k = Math.min(1, (n ?? 0) / MAX);
      arc.setAttribute("stroke", (n ?? 0) >= 120 ? "#f43f5e" : (n ?? 0) >= 80 ? "#fbbf24" : "#34d399");
      arc.style.strokeDasharray = `${SWEEP * k} ${FULL}`;
      arc.style.opacity = k > 0.005 ? "1" : "0"; // round caps would leave a dot at zero
      needle.style.transform = `rotate(${-ARC / 2 + ARC * k}deg)`;
      number.textContent = n == null ? "–" : String(n);
    },
  };
}
