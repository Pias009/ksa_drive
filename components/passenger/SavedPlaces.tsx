"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { PlaceInput, type PlaceValue } from "@/components/PlaceInput";
import { btn, Card, EmptyState, inputCls } from "@/components/ui";
import { removeSavedPlace, savePlaceForUser } from "@/lib/actions/places";
import { Icon } from "@/components/icons";

export function SavedPlaces({ cityId, saved, recent }: { cityId: string | null; saved: { id: string; label: string; name: string; city: string }[]; recent: PlaceValue[] }) {
  const router = useRouter();
  const [place, setPlace] = useState<PlaceValue | null>(null);
  const [label, setLabel] = useState("Home");
  const [pending, start] = useTransition();

  const save = (p: PlaceValue, l: string) =>
    start(async () => {
      await savePlaceForUser(p.id, l);
      setPlace(null);
      router.refresh();
    });

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {saved.length === 0 ? (
        <EmptyState title="No saved places yet" icon={<Icon name="pin" size={30} />}>Save Home and Work for one-tap booking.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {saved.map((s) => (
            <li key={s.id} className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-line">
              <Icon name={s.label === "Home" ? "home" : s.label === "Work" ? "briefcase" : "star"} size={20} className="shrink-0 text-brand-700" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{s.label}</p>
                <p className="truncate text-sm text-muted">{s.name} · {s.city}</p>
              </div>
              <button disabled={pending} onClick={() => start(async () => { await removeSavedPlace(s.id); router.refresh(); })} className="text-sm text-rose-600 hover:underline">
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-4">
        <Card className="space-y-3 p-4">
          <p className="font-semibold">Add a place</p>
          <div className="flex flex-wrap gap-1.5">
            {["Home", "Work", "Gym", "School", "Family"].map((l) => (
              <button key={l} onClick={() => setLabel(l)} className={`rounded-full px-3 py-1 text-xs ring-1 ${label === l ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line"}`}>{l}</button>
            ))}
          </div>
          <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={30} className={inputCls} aria-label="Label" />
          <PlaceInput value={place} onChange={setPlace} cityId={cityId} placeholder="Search the place" />
          <button disabled={!place || pending} onClick={() => place && save(place, label)} className={btn("primary")}>Save place</button>
        </Card>

        {recent.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-semibold text-muted">Recently used</p>
            <div className="flex flex-wrap gap-2">
              {recent.map((p) => (
                <button key={p.id} onClick={() => setPlace(p)} className="rounded-full bg-white px-3 py-1.5 text-sm ring-1 ring-line hover:ring-brand-300">{p.nameEn}</button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
