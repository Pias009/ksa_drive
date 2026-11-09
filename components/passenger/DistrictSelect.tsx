"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { PlaceValue } from "@/components/PlaceInput";
import { inputCls } from "@/components/ui";
import { cn } from "@/lib/utils";

export type District = { id: string; nameEn: string; nameAr: string | null; lat?: number; lng?: number; cityId?: string };

/** Picker that lists every Riyadh district by name (filterable). No landmarks, no free text. */
export function DistrictSelect({
  districts,
  value,
  onChange,
  placeholder,
  dot,
  ariaLabel,
  exclude,
}: {
  districts: District[];
  value: PlaceValue | null;
  onChange: (p: PlaceValue | null) => void;
  placeholder: string;
  dot: "pickup" | "stop" | "drop";
  ariaLabel: string;
  exclude?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return districts.filter((d) => d.id !== exclude && (!t || d.nameEn.toLowerCase().includes(t) || (d.nameAr ?? "").includes(q.trim())));
  }, [districts, q, exclude]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function pick(d: District) {
    onChange({ id: d.id, nameEn: d.nameEn, nameAr: d.nameAr, kind: "district", lat: d.lat, lng: d.lng, cityId: d.cityId });
    setQ("");
    setOpen(false);
  }

  return (
    <div ref={box} className="relative">
      <span
        className={cn(
          "pointer-events-none absolute left-3.5 top-[22px] z-10 size-2.5 -translate-y-1/2 rounded-full ring-4",
          dot === "pickup" && "bg-emerald-500 ring-emerald-100",
          dot === "stop" && "bg-amber-500 ring-amber-100",
          dot === "drop" && "bg-brand-700 ring-brand-100",
        )}
      />
      <input
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        value={open ? q : value?.nameEn ?? ""}
        placeholder={value ? value.nameEn : placeholder}
        onFocus={() => {
          setOpen(true);
          setActive(0);
        }}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, list.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && list[active]) {
            e.preventDefault();
            pick(list[active]);
          } else if (e.key === "Escape") setOpen(false);
        }}
        className={cn(inputCls, "pl-9 pr-16", value && !open && "border-brand-300 bg-brand-50/40 font-medium")}
      />
      <span className="pointer-events-none absolute right-3 top-[22px] -translate-y-1/2 text-xs text-muted">{open ? `${list.length}` : "▾"}</span>
      {open && (
        <div id={listId} role="listbox" className="absolute z-30 mt-1.5 max-h-72 w-full overflow-auto rounded-xl bg-white p-1.5 shadow-xl ring-1 ring-line">
          {list.length === 0 && <p className="px-3 py-2 text-sm text-muted">No district matches “{q}”.</p>}
          {list.map((d, i) => (
            <button
              type="button"
              role="option"
              aria-selected={value?.id === d.id}
              key={d.id}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(d)}
              className={cn("flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm", i === active && "bg-brand-50", value?.id === d.id && "font-semibold text-brand-700")}
            >
              <span>{d.nameEn}</span>
              {d.nameAr && <span className="text-xs text-muted" dir="rtl">{d.nameAr}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
