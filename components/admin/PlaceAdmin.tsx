"use client";

import { useState } from "react";
import { ActionButton } from "@/components/admin/ActionButton";
import { ActionForm, SubmitButton } from "@/components/forms";
import { PlaceInput, type PlaceValue } from "@/components/PlaceInput";
import { Field, inputCls } from "@/components/ui";
import { approvePlace, deletePlace, mergePlace, savePlace } from "@/lib/actions/admin";
import { PLACE_KINDS } from "@/lib/constants";

type P = { id: string; nameEn: string; nameAr: string | null; cityId: string; kind: string; lat: number; lng: number; status: string };
type City = { id: string; nameEn: string };

export function PlaceEditor({ place, cities, onDone }: { place: P | null; cities: City[]; onDone?: () => void }) {
  return (
    <ActionForm action={savePlace.bind(null, place?.id ?? null)} className="space-y-3" resetOnSuccess={!place} onSuccess={onDone}>
      <div className="grid grid-cols-2 gap-2">
        <Field label="English name"><input name="nameEn" required defaultValue={place?.nameEn} className={inputCls} /></Field>
        <Field label="Arabic name"><input name="nameAr" dir="rtl" defaultValue={place?.nameAr ?? ""} className={inputCls} /></Field>
        <Field label="City">
          <select name="cityId" defaultValue={place?.cityId ?? ""} required className={inputCls}>
            <option value="" disabled>Choose…</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{c.nameEn}</option>)}
          </select>
        </Field>
        <Field label="Kind">
          <select name="kind" defaultValue={place?.kind ?? "landmark"} className={inputCls}>
            {PLACE_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </Field>
        <Field label="Latitude" hint="From Google Maps: right-click → coordinates"><input name="lat" required inputMode="decimal" defaultValue={place?.lat} className={`${inputCls} font-mono`} placeholder="24.7136" /></Field>
        <Field label="Longitude"><input name="lng" required inputMode="decimal" defaultValue={place?.lng} className={`${inputCls} font-mono`} placeholder="46.6753" /></Field>
      </div>
      {place?.status === "PENDING" && (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="approve" defaultChecked className="accent-brand-600" /> Approve this place</label>
      )}
      <SubmitButton size="sm">{place ? "Save changes" : "Add place"}</SubmitButton>
    </ActionForm>
  );
}

export function PlaceRowActions({ place, cities }: { place: P; cities: City[] }) {
  const [mode, setMode] = useState<"none" | "edit" | "merge">("none");
  const [target, setTarget] = useState<PlaceValue | null>(null);
  return (
    <div className="min-w-56 space-y-2">
      <div className="flex flex-wrap gap-1">
        {place.status === "PENDING" && <ActionButton action={approvePlace.bind(null, place.id)} variant="primary">Approve</ActionButton>}
        <button onClick={() => setMode(mode === "edit" ? "none" : "edit")} className="rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50">Edit</button>
        <button onClick={() => setMode(mode === "merge" ? "none" : "merge")} className="rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50">Merge</button>
        <ActionButton action={deletePlace.bind(null, place.id)} variant="ghost" confirm="Delete?">Delete</ActionButton>
      </div>
      {mode === "edit" && (
        <div className="rounded-xl bg-cream p-3">
          <PlaceEditor place={place} cities={cities} onDone={() => setMode("none")} />
        </div>
      )}
      {mode === "merge" && (
        <div className="space-y-2 rounded-xl bg-cream p-3">
          <p className="text-xs text-muted">Merge <b>{place.nameEn}</b> into (rides, routes and usage move over):</p>
          <PlaceInput value={target} onChange={setTarget} cityId={place.cityId} allowCreate={false} online={false} placeholder="Main place" />
          {target && <ActionButton action={mergePlace.bind(null, place.id, target.id)} variant="primary" confirm={`Merge into ${target.nameEn}?`}>Merge</ActionButton>}
        </div>
      )}
    </div>
  );
}
