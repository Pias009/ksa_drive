// Pure text matching for the place search box (no DB, no network) so it can be tested on its own.
import { normalizePlaceName } from "@/lib/geo";

const ARABIC = /[\u0600-\u06FF]/;
export const hasArabic = (s: string) => ARABIC.test(s);

// Spellings people use for the same word. Applied to both the query and the place name.
const SYNONYMS: Record<string, string> = {
  centre: "center",
  centr: "center",
  intl: "international",
  int: "international",
  univ: "university",
  uni: "university",
  hosp: "hospital",
  st: "street",
  rd: "road",
  mol: "mall",
  twr: "tower",
};

/** Lower-case, accents and Arabic diacritics removed, letter variants unified (أ إ آ → ا, ة → ه, ى → ي). */
export function normText(s: string): string {
  return normalizePlaceName(
    s
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "") // harakat, tatweel
      .replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627")
      .replace(/\u0629/g, "\u0647")
      .replace(/\u0649/g, "\u064A")
      .replace(/\u0624/g, "\u0648")
      .replace(/\u0626/g, "\u064A"),
  )
    .split(" ")
    .map((w) => SYNONYMS[w] ?? w)
    .join(" ");
}

// Words that say what kind of place it is or which city, so "nakheel mall riyadh" still finds "Al Nakheel".
const KIND_WORDS: Record<string, string[]> = {
  mall: ["mall", "مول", "center", "مركز"],
  airport: ["airport", "مطار"],
  hospital: ["hospital", "مستشفي", "clinic"],
  university: ["university", "جامعه", "college"],
  station: ["station", "محطه"],
};

/** Edit distance with an early exit once it goes above `max`. */
function within(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}

/** How well one query word matches one name word: 1 exact … 0 none. */
function wordMatch(q: string, w: string): number {
  if (q === w) return 1;
  if (w.startsWith(q)) return q.length >= 2 ? 0.9 : 0.5;
  // Arabic names carry the article: "نخيل" should match "النخيل"
  if (w.startsWith("ال") && w.slice(2).startsWith(q)) return 0.85;
  if (q.length >= 3 && w.includes(q)) return 0.6;
  if (q.length >= 4) {
    const max = q.length >= 7 ? 2 : 1;
    // typo: "kingdon" → "kingdom". A name word shorter than what was typed ("grand" for "granda") is a weaker hit.
    if (within(q, w, max)) return w.length < q.length ? 0.45 : 0.55;
    if (w.length > q.length && within(q, w.slice(0, q.length), max)) return 0.5; // typo while still typing
  }
  return 0;
}

export type Matchable = { nameEn: string; nameAr?: string | null; kind?: string; cityName?: string };

/**
 * 0–100 relevance of a place for what the person typed.
 * 100 exact name · 90 name starts with it · 80 a word in the name starts with it · 40–75 every word matches
 * (also with typos) · 2 of 3 words ≈ 35 · below 30 is not shown.
 */
export function matchScore(query: string, place: Matchable): number {
  const qn = normText(query);
  if (!qn) return 0;
  const s = scoreNorm(qn, place);
  // the article typed without its space: "alnakheel", "alnakh"
  const al = /^(al|el)([a-z\u0600-\u06ff]{3,})/.exec(qn);
  return al ? Math.max(s, scoreNorm(`al ${qn.slice(al[1].length)}`, place)) : s;
}

function scoreNorm(qn: string, place: Matchable): number {
  const qCompact = qn.replace(/ /g, "");
  const qWords = qn.split(" ");
  const city = place.cityName ? normText(place.cityName) : "";
  const kindWords = place.kind ? (KIND_WORDS[place.kind] ?? []) : [];

  let best = 0;
  for (const raw of [place.nameEn, place.nameAr]) {
    if (!raw) continue;
    const f = normText(raw);
    if (!f) continue;
    const words = f.split(" ");
    const fNoAl = f.replace(/\bal /g, "");

    if (f === qn || fNoAl === qn || words.join("") === qCompact) return 100;
    if (f.startsWith(qn) || fNoAl.startsWith(qn)) best = Math.max(best, 90);
    else if (` ${f}`.includes(` ${qn}`)) best = Math.max(best, 80);
    // whole words typed without spaces: "kingkhalid" (not "granda" inside "grand auditorium")
    else if (qCompact.length >= 4 && words.some((_, i) => words.slice(i).some((_, j) => words.slice(i, i + j + 1).join("") === qCompact))) best = Math.max(best, 75);

    let sum = 0;
    let hit = 0;
    let extras = 0; // query words that only name the city or the kind
    for (const q of qWords) {
      let m = 0;
      for (const w of words) m = Math.max(m, wordMatch(q, w));
      if (m > 0) {
        sum += m;
        hit++;
      } else if ((city && (city === q || city.startsWith(q) || within(q, city, 1))) || kindWords.some((k) => k === q || (q.length >= 3 && k.startsWith(q)))) {
        extras++;
      }
    }
    if (!hit) continue;
    const real = qWords.length - extras;
    if (hit === real) best = Math.max(best, 40 + 35 * (sum / hit));
    else best = Math.max(best, Math.round(60 * (hit / real) * (sum / hit) - 5)); // 2 of 3 words ≈ 35
  }
  return Math.round(best);
}

/** [start, end) ranges of `text` matching words of `query`, for bold highlighting in the results. */
export function highlightRanges(text: string, query: string): [number, number][] {
  const lower = text.toLowerCase();
  const out: [number, number][] = [];
  const words = query
    .toLowerCase()
    .split(/[\s,.-]+/)
    .filter((w) => w.length >= 2)
    .sort((a, b) => b.length - a.length);
  for (const w of words) {
    let i = lower.indexOf(w);
    while (i !== -1) {
      if (!out.some(([s, e]) => i < e && i + w.length > s)) out.push([i, i + w.length]);
      i = lower.indexOf(w, i + w.length);
    }
  }
  return out.sort((a, b) => a[0] - b[0]);
}
