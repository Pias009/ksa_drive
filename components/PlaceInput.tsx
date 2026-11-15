"use client";

import { useEffect, useId, useRef, useState } from "react";
import { addPlace } from "@/lib/actions/places";
import { inputCls } from "@/components/ui";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/icons";

export type PlaceValue = { id: string; nameEn: string; nameAr?: string | null; kind?: string; cityId?: string; cityName?: string; status?: string; lat?: number; lng?: number };

// icon per place type in the search results (SVG icons, not emoji)
const KIND_ICON: Record<string, string> = {
  airport: "plane", mall: "building", university: "building", hospital: "plus", station: "train", district: "pin", landmark: "star", custom: "pin",
};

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
}) {
  const [q, setQ] = useState(value?.nameEn ?? "");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<PlaceValue[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [area, setArea] = useState<PlaceValue | null>(null);
  const [error, setError] = useState("");
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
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
        const res = await fetch(`/api/places?${qs}`, { signal: ctrl.signal });
        const data = await res.json();
        setResults(data.results ?? []);
        setActive(0);
      } catch {}
      setLoading(false);
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, open, cityId, exclude, nearKey]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function pick(p: PlaceValue) {
    onChange(p);
    setQ(p.nameEn);
    setOpen(false);
    setCreating(false);
  }

  async function create() {
    if (!area) return setError("Choose the area this place is in.");
    setError("");
    const res = await addPlace(q, area.id);
    if (res.error || !res.place) return setError(res.error ?? "Could not save.");
    pick(res.place);
    setArea(null);
  }

  const exact = results.some((r) => r.nameEn.toLowerCase() === q.trim().toLowerCase());
  const showCreate = allowCreate && q.trim().length >= 3 && !exact && !loading;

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
            } else if (e.key === "Enter" && results[active]) {
              e.preventDefault();
              pick(results[active]);
            } else if (e.key === "Escape") setOpen(false);
          }}
          placeholder={placeholder}
          className={cn(inputCls, dot && "pl-9", value && "border-brand-300 bg-brand-50/40 font-medium")}
        />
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
        <div id={listId} role="listbox" className="absolute z-30 mt-1.5 max-h-80 w-full overflow-auto rounded-xl bg-white p-1.5 shadow-xl ring-1 ring-line">
          {loading && results.length === 0 && <p className="px-3 py-2 text-sm text-muted">Searching…</p>}
          {results.map((r, i) => (
            <button
              type="button"
              role="option"
              aria-selected={i === active}
              key={r.id}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(r)}
              className={cn("flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left", i === active && "bg-brand-50")}
            >
              <Icon name={KIND_ICON[r.kind ?? "landmark"] ?? "pin"} size={18} className="mt-0.5 shrink-0 text-brand-500" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{r.nameEn}</span>
                <span className="block truncate text-xs text-muted">
                  {r.nameAr ? `${r.nameAr} · ` : ""}
                  {r.cityName}
                  {r.status === "PENDING" ? " · new" : ""}
                </span>
              </span>
            </button>
          ))}
          {!loading && results.length === 0 && q.trim().length < 3 && <p className="px-3 py-2 text-sm text-muted">Type at least 3 letters…</p>}
          {!loading && results.length === 0 && q.trim().length >= 3 && !allowCreate && <p className="px-3 py-2 text-sm text-muted">No place matches “{q.trim()}”.</p>}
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
              <PlaceInput value={area} onChange={setArea} cityId={cityId} allowCreate={false} placeholder="e.g. Olaya, Al Malqa…" ariaLabel="Area" />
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
