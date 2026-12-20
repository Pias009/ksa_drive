"use client";

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { addPlace, importPlace } from "@/lib/actions/places";
import { inputCls } from "@/components/ui";
import { Spinner } from "@/components/forms";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/icons";
import { highlightRanges } from "@/lib/place-search";
import { haversineKm } from "@/lib/geo";

/** "350 m" · "2.4 km" · "18 km": how far a result is from the passenger / pin */
function awayLabel(km: number): string {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

export type PlaceValue = { id: string; nameEn: string; nameAr?: string | null; kind?: string; cityId?: string; cityName?: string; status?: string; lat?: number; lng?: number };
/** a search result: may be an OpenStreetMap place not saved yet (`ref`) */
type Result = PlaceValue & { area?: string | null; ref?: string };

// icon and label per place type in the search results (SVG icons, not emoji)
const KIND_ICON: Record<string, string> = {
  airport: "plane", mall: "building", university: "building", hospital: "plus", station: "train", district: "pin", street: "road", landmark: "star", custom: "pin",
};
const KIND_LABEL: Record<string, string> = {
  airport: "Airport", mall: "Shopping", university: "University", hospital: "Hospital", station: "Station", district: "Area", street: "Street", landmark: "Place", custom: "Place",
};

/** Name with the typed letters in bold, like every good search box. */
function Highlight({ text, query }: { text: string; query: string }) {
  const ranges = highlightRanges(text, query);
  if (!ranges.length) return <>{text}</>;
  const parts: ReactNode[] = [];
  let at = 0;
  ranges.forEach(([s, e], i) => {
    if (s > at) parts.push(<Fragment key={`t${i}`}>{text.slice(at, s)}</Fragment>);
    parts.push(<b key={`b${i}`} className="font-semibold text-ink">{text.slice(s, e)}</b>);
    at = e;
  });
  if (at < text.length) parts.push(<Fragment key="end">{text.slice(at)}</Fragment>);
  return <>{parts}</>;
}

/**
 * Place autocomplete backed by the database. If the place isn't found,
 * the user can add it (choosing the area it's in) and it's saved for everyone.
 */
export function PlaceInput({
  value,
  onChange,
  placeholder = "Search a place",
  cityId,
  allowCreate = true,
  dot,
  autoFocus,
  ariaLabel,
  exclude,
  near,
  emptyHint,
  online = true,
}: {
  value: PlaceValue | null;
  onChange: (p: PlaceValue | null) => void;
  placeholder?: string;
  cityId?: string | null;
  allowCreate?: boolean;
  dot?: "pickup" | "stop" | "drop";
  autoFocus?: boolean;
  ariaLabel?: string;
  /** hide this place kind from results (e.g. "district") */
  exclude?: string;
  /** list places closest to this point first */
  near?: { lat: number; lng: number } | null;
  /** shown under the results when nothing fits, e.g. "drop a pin" */
  emptyHint?: string;
  /** also find places we haven't stored yet on OpenStreetMap (saved at their real spot when picked) */
  online?: boolean;
}) {
  const [q, setQ] = useState(value?.nameEn ?? "");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [searched, setSearched] = useState(""); // query the shown results belong to
  const [saving, setSaving] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [area, setArea] = useState<PlaceValue | null>(null);
  const [error, setError] = useState("");
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQ(value?.nameEn ?? "");
  }, [value?.id, value?.nameEn]);

  const nearKey = near ? `${near.lat},${near.lng}` : "";
  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ q });
        if (cityId) qs.set("city", cityId);
        if (exclude) qs.set("exclude", exclude);
        if (nearKey) qs.set("near", nearKey);
        if (online && q.trim().length >= 3) qs.set("online", "1");
        const res = await fetch(`/api/places?${qs}`, { signal: ctrl.signal });
        const data = await res.json();
        setResults(data.results ?? []);
        setSearched(q);
        setActive(0);
        setLoading(false);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setLoading(false);
      }
    }, q.trim().length >= 3 ? 250 : 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, open, cityId, exclude, nearKey, online]);

  // keep the row picked with the arrow keys in view
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function done(p: PlaceValue) {
    onChange(p);
    setQ(p.nameEn);
    setOpen(false);
    setCreating(false);
    setError("");
  }

  async function pick(r: Result) {
    if (!r.ref) return done(r);
    // found on the map, not stored yet: save it at its real spot first
    setSaving(r.id);
    setError("");
    const res = await importPlace(r.ref);
    setSaving(null);
    if (res.error || !res.place) return setError(res.error ?? "Could not use this place.");
    done(res.place);
  }

  async function create() {
    if (!area) return setError("Choose the area this place is in.");
    setError("");
    const res = await addPlace(q, area.id);
    if (res.error || !res.place) return setError(res.error ?? "Could not save.");
    done(res.place);
    setArea(null);
  }

  const term = q.trim();
  const exact = results.some((r) => r.nameEn.toLowerCase() === term.toLowerCase());
  const showCreate = allowCreate && term.length >= 3 && !exact && !loading;
  const stale = loading && searched !== q;

  return (
    <div ref={boxRef} className="relative">
      <div className="relative">
        {dot && (
          <span
            className={cn(
              "pointer-events-none absolute left-3.5 top-1/2 size-2.5 -translate-y-1/2 rounded-full ring-4",
              dot === "pickup" && "bg-emerald-500 ring-emerald-100",
              dot === "stop" && "bg-amber-500 ring-amber-100",
              dot === "drop" && "bg-brand-700 ring-brand-100",
            )}
          />
        )}
        <input
          value={q}
          autoFocus={autoFocus}
          aria-label={ariaLabel ?? placeholder}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setCreating(false);
            if (value) onChange(null);
          }}
          onKeyDown={(e) => {
            if (!open) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && results[active] && !saving) {
              e.preventDefault();
              pick(results[active]);
            } else if (e.key === "Escape") setOpen(false);
          }}
          placeholder={placeholder}
          className={cn(inputCls, dot && "pl-9", value && "border-brand-300 bg-brand-50/40 font-medium")}
        />
        {!value && loading && term.length > 0 && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true">
            <Spinner />
          </span>
        )}
        {value && (
          <button
            type="button"
            aria-label="Clear"
            onClick={() => {
              onChange(null);
              setQ("");
              setOpen(true);
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-muted hover:bg-stone-100"
          >
            ×
          </button>
        )}
      </div>

      {open && (
        <div
          id={listId}
          ref={listRef}
          role="listbox"
          aria-busy={loading}
          className="absolute z-30 mt-1.5 max-h-96 w-full overflow-auto overscroll-contain rounded-xl bg-white p-1.5 shadow-xl ring-1 ring-line"
        >
          {loading && results.length === 0 && (
            <div className="space-y-1 p-1" aria-label="Searching">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3 rounded-lg px-2 py-2">
                  <span className="size-8 shrink-0 animate-pulse rounded-full bg-stone-100" />
                  <span className="flex-1 space-y-1.5">
                    <span className="block h-3 w-2/3 animate-pulse rounded bg-stone-100" />
                    <span className="block h-2.5 w-1/3 animate-pulse rounded bg-stone-100" />
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className={cn("transition-opacity", stale && results.length > 0 && "opacity-60")}>
            {results.map((r, i) => {
              // a pasted coordinate / maps link: that exact spot
              const exactSpot = r.id.startsWith("pt:");
              const sub = [exactSpot ? "Exact spot" : (KIND_LABEL[r.kind ?? ""] ?? "Place"), r.area, r.cityName].filter(Boolean);
              const away = near && r.lat != null && r.lng != null ? awayLabel(haversineKm(near, { lat: r.lat, lng: r.lng })) : null;
              const ar = r.nameAr && r.nameAr !== r.nameEn ? r.nameAr : null;
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  data-i={i}
                  key={r.id}
                  disabled={saving !== null}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(r)}
                  className={cn("flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left disabled:cursor-wait", i === active && "bg-brand-50")}
                >
                  <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", i === active ? "bg-white text-brand-600" : "bg-stone-100 text-stone-600")}>
                    {saving === r.id ? <Spinner /> : <Icon name={exactSpot ? "locate" : (KIND_ICON[r.kind ?? "landmark"] ?? "pin")} size={16} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate text-sm text-stone-700">
                        <Highlight text={r.nameEn} query={term} />
                      </span>
                      {ar && (
                        <span dir="rtl" lang="ar" className="ml-auto max-w-[45%] shrink-0 truncate text-xs text-muted">
                          {ar}
                        </span>
                      )}
                    </span>
                    <span className="flex items-baseline gap-2 text-xs text-muted">
                      <span className="min-w-0 truncate">
                        {sub.join(" · ")}
                        {r.status === "PENDING" ? " · new" : ""}
                      </span>
                      {away && !exactSpot && <span className="ml-auto shrink-0 tabular-nums">{away}</span>}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {error && !creating && <p className="px-3 py-2 text-xs text-rose-600">{error}</p>}
          {!loading && results.length === 0 && term.length > 0 && term.length < 3 && <p className="px-3 py-2 text-sm text-muted">Keep typing…</p>}
          {!loading && results.length === 0 && term.length === 0 && <p className="px-3 py-2 text-sm text-muted">Type or paste a place, address, road or Google Maps link.</p>}
          {!loading && results.length === 0 && term.length >= 3 && !allowCreate && (
            <div className="px-3 py-3 text-sm">
              <p className="font-medium text-ink">No place found for “{term}”</p>
              <p className="mt-0.5 text-xs text-muted">Check the spelling, or try the mall, hospital or landmark next to it.</p>
            </div>
          )}
          {emptyHint && !loading && <p className="px-3 py-2 text-xs text-muted">{emptyHint}</p>}
          {showCreate && !creating && (
            <button type="button" onClick={() => setCreating(true)} className="mt-1 flex w-full items-center gap-2 rounded-lg border border-dashed border-brand-200 px-3 py-2 text-left text-sm text-brand-700 hover:bg-brand-50">
              <span className="text-lg leading-none">+</span> Add “{q.trim()}” as a new place
            </button>
          )}
          {creating && (
            <div className="mt-1 space-y-2 rounded-lg bg-sand-light p-3">
              <p className="text-xs text-brand-800">
                Which area or landmark is <b>{q.trim()}</b> in or next to? We use it for distance and fare.
              </p>
              <PlaceInput value={area} onChange={setArea} cityId={cityId} allowCreate={false} online={false} placeholder="e.g. Olaya, Al Malqa…" ariaLabel="Area" />
              {error && <p className="text-xs text-rose-600">{error}</p>}
              <div className="flex gap-2">
                <button type="button" onClick={create} className="h-9 rounded-lg bg-brand-600 px-3 text-sm font-medium text-white hover:bg-brand-700">
                  Save place
                </button>
                <button type="button" onClick={() => setCreating(false)} className="h-9 rounded-lg px-3 text-sm text-muted hover:bg-white">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
