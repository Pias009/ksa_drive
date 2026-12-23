// The dial floating above each car on the live map. Plain DOM, because map markers live outside React.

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
      <circle data-arc cx="32" cy="32" r="${R}" stroke-dasharray="0 ${FULL}" style="transition:stroke-dasharray .8s linear,stroke .4s"/>
    </g>
    <line data-needle x1="32" y1="10" x2="32" y2="15.5" stroke="#fff" stroke-width="2.5" stroke-linecap="round" style="transform-origin:32px 32px;transition:transform .8s linear"/>
  </svg>
  <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;line-height:1">
    <span data-speed style="font-size:19px;font-weight:700;font-variant-numeric:tabular-nums"></span>
    <span style="margin-top:2px;font-size:8px;color:#cbd5e1">km/h</span>
  </div>
</div>
<div data-name style="margin-top:3px;max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:999px;background:#0b1220e6;padding:2px 8px;font-size:11px;font-weight:600;color:#fff"></div>`;

export function createSpeedometer() {
  const el = document.createElement("div");
  el.style.cssText = "display:flex;flex-direction:column;align-items:center;pointer-events:none";
  el.innerHTML = TEMPLATE; // fixed markup only; names go in through textContent
  const part = <T extends Element>(k: string) => el.querySelector<T>(`[data-${k}]`)!;
  const arc = part<SVGCircleElement>("arc");
  const needle = part<SVGLineElement>("needle");
  const number = part<HTMLElement>("speed");
  const label = part<HTMLElement>("name");
  return {
    el,
    /** speed in km/h, or null when unknown */
    set(name: string, speed: number | null) {
      const k = Math.min(1, (speed ?? 0) / MAX);
      arc.setAttribute("stroke", (speed ?? 0) >= 120 ? "#f43f5e" : (speed ?? 0) >= 80 ? "#fbbf24" : "#34d399");
      arc.style.strokeDasharray = `${SWEEP * k} ${FULL}`;
      arc.style.opacity = k > 0.005 ? "1" : "0"; // round caps would leave a dot at zero
      needle.style.transform = `rotate(${-ARC / 2 + ARC * k}deg)`;
      number.textContent = speed == null ? "–" : String(Math.round(speed));
      label.textContent = name;
    },
  };
}
