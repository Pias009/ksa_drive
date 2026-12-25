// A small, dependency-free PDF writer for ride receipts (one A4 page, Helvetica, Latin text).
// Built from the stored ride every time, so a completed ride always has the same receipt.

const W = 595;
const H = 842;

// Helvetica / Helvetica-Bold advance widths for ASCII 32–126 (1/1000 em), for right-aligned amounts.
const REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

type Font = "R" | "B";
type RGB = [number, number, number];

/** Keeps Latin text; anything the standard fonts can't draw (e.g. Arabic) is dropped. */
export function pdfSafe(s: string | null | undefined) {
  return (s ?? "").replace(/[‐-―]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/→/g, "->").replace(/[^\x20-\x7e\xa0-\xff]/g, "").replace(/\s+/g, " ").trim();
}

class Page {
  private ops: string[] = [];

  width(text: string, size: number, font: Font = "R") {
    const table = font === "B" ? BOLD : REG;
    let w = 0;
    for (const ch of text) {
      const c = ch.charCodeAt(0);
      w += c >= 32 && c <= 126 ? table[c - 32] : 556;
    }
    return (w * size) / 1000;
  }

  /** Text at (x, y) measured from the top-left; `align: "right"` ends the text at x. */
  text(x: number, y: number, text: string, { size = 10, font = "R" as Font, color = [0.1, 0.16, 0.16] as RGB, align = "left" as "left" | "right" } = {}) {
    const t = pdfSafe(text);
    if (!t) return;
    const left = align === "right" ? x - this.width(t, size, font) : x;
    const esc = t.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
    this.ops.push(`${color.join(" ")} rg BT /${font === "B" ? "F2" : "F1"} ${size} Tf 1 0 0 1 ${left.toFixed(2)} ${(H - y).toFixed(2)} Tm (${esc}) Tj ET`);
  }

  rect(x: number, y: number, w: number, h: number, color: RGB) {
    this.ops.push(`${color.join(" ")} rg ${x} ${H - y - h} ${w} ${h} re f`);
  }

  line(x1: number, y: number, x2: number, color: RGB = [0.87, 0.89, 0.86], width = 1) {
    this.ops.push(`${color.join(" ")} RG ${width} w ${x1} ${H - y} m ${x2} ${H - y} l S`);
  }

  content() {
    return this.ops.join("\n");
  }
}

function build(content: string, title: string) {
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`,
    `<< /Title (${pdfSafe(title).replace(/[()\\]/g, "")}) /Producer (goti) >>`,
  ];
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

export type ReceiptData = {
  number: string;
  issuedAt: string;
  passenger: string;
  chauffeur: string;
  car: string;
  plate: string;
  category: string;
  tripLabel: string;
  stops: { kind: string; name: string }[];
  pickupAt: string;
  startedAt: string;
  endedAt: string;
  duration: string;
  distance: string | null;
  tripFare: number;
  waiting: { minutes: number; charge: number } | null;
  /** extensions the chauffeur accepted during the trip (extra hours / stop / waiting) */
  extensions?: { label: string; amount: number }[];
  /** time past the booked end, after the free minutes */
  overtime?: { minutes: number; charge: number } | null;
  /** driven on after the drop-off */
  extra?: { distance: string; charge: number } | null;
  vat: number;
  total: number;
  payment: string;
  company: { name: string; site: string; email: string };
};

const money = (n: number) => `SAR ${n.toFixed(2)}`;
const BRAND: RGB = [0.043, 0.392, 0.4];
const MUTED: RGB = [0.36, 0.44, 0.45];

/** The receipt as PDF bytes. */
export function receiptPdf(d: ReceiptData): Buffer {
  const p = new Page();
  const L = 48;
  const R = W - 48;

  // header band
  p.rect(0, 0, W, 104, BRAND);
  p.text(L, 58, d.company.name, { size: 30, font: "B", color: [1, 1, 1] });
  p.text(R, 50, "Ride receipt", { size: 16, font: "B", color: [1, 1, 1], align: "right" });
  p.text(R, 70, d.number, { size: 10, color: [0.85, 0.93, 0.93], align: "right" });

  let y = 140;
  const row = (label: string, value: string, opts: { bold?: boolean; size?: number } = {}) => {
    p.text(L, y, label, { size: opts.size ?? 10, color: MUTED });
    p.text(R, y, value, { size: opts.size ?? 10, font: opts.bold ? "B" : "R", align: "right" });
    y += (opts.size ?? 10) + 9;
  };
  const heading = (t: string) => {
    y += 8;
    p.text(L, y, t, { size: 12, font: "B", color: BRAND });
    y += 8;
    p.line(L, y, R);
    y += 16;
  };

  row("Issued", d.issuedAt);
  row("Payment", d.payment);

  heading("Trip");
  row("Type", d.tripLabel);
  row("Car type", d.category);
  row("Pickup time", d.pickupAt);
  row("Started", d.startedAt);
  row("Ended", d.endedAt);
  row("Duration", d.duration);
  if (d.distance) row("Distance", d.distance);

  heading("Route");
  for (const s of d.stops) {
    p.text(L, y, s.kind, { size: 10, color: MUTED });
    p.text(L + 90, y, s.name || "-", { size: 10 });
    y += 19;
  }

  heading("Passenger & chauffeur");
  row("Passenger", d.passenger || "-");
  row("Chauffeur", d.chauffeur || "-");
  row("Car", [d.car, d.plate].filter(Boolean).join(" · ") || "-");

  heading("Fare");
  row("Trip fare", money(d.tripFare));
  row(d.waiting?.minutes ? `Waiting (${d.waiting.minutes} min charged)` : "Waiting", money(d.waiting?.charge ?? 0));
  for (const e of d.extensions ?? []) row(`Extension: ${pdfSafe(e.label)}`, money(e.amount));
  if (d.overtime?.charge) row(`Overtime (${d.overtime.minutes} min charged)`, money(d.overtime.charge));
  if (d.extra?.charge) row(`Extra distance (${d.extra.distance} past the drop-off)`, money(d.extra.charge));
  if (d.vat > 0) row("Includes VAT (15%)", money(d.vat));
  y += 4;
  p.rect(L - 10, y - 16, R - L + 20, 34, [0.92, 0.96, 0.96]);
  p.text(L, y + 5, "Total paid", { size: 13, font: "B" });
  p.text(R, y + 5, money(d.total), { size: 15, font: "B", color: BRAND, align: "right" });

  // footer
  p.line(L, H - 70, R);
  p.text(L, H - 50, `${d.company.name} · ${d.company.site} · ${d.company.email}`, { size: 9, color: MUTED });
  p.text(L, H - 36, "Generated automatically when the ride was completed. Keep it for your expense claim.", { size: 8, color: MUTED });

  return build(p.content(), `${d.company.name} receipt ${d.number}`);
}
