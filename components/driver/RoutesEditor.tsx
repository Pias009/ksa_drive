"use client";

import { useState, useTransition } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { PlaceInput, type PlaceValue } from "@/components/PlaceInput";
import { Field, inputCls } from "@/components/ui";
import { deleteRoute, saveRoute, setAcceptAnywhere, toggleRoute } from "@/lib/actions/driver";
import { DAY_NAMES } from "@/lib/constants";
import { cn } from "@/lib/utils";

type Route = { id: string; days: number[]; startTime: string; endTime: string; active: boolean; points: string[] };

export function RoutesEditor({ routes, cityId, acceptAnywhere }: { routes: Route[]; cityId: string | null; acceptAnywhere: boolean }) {
  const [from, setFrom] = useState<PlaceValue | null>(null);
  const [to, setTo] = useState<PlaceValue | null>(null);
  const [via, setVia] = useState<(PlaceValue | null)[]>([]);
  const [formKey, setFormKey] = useState(0);
  const [pending, start] = useTransition();

  const points = [from, ...via, to].map((p) => p?.id ?? "").filter(Boolean);

  // sized by its own box, not the screen: two columns on the wide "My routes" page, one inside the narrow sign-up step
  return (
    <div className="@container">
      <div className="grid items-start gap-4 @3xl:grid-cols-2 @3xl:grid-rows-[auto_1fr]">
        {routes.length > 0 && (
          <ul className="space-y-2 @3xl:col-start-2">
            {routes.map((r) => (
              <li key={r.id} className={cn("rounded-2xl bg-white p-4 ring-1 ring-line", !r.active && "opacity-60")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{r.points.join("  →  ")}</p>
                    <p className="mt-1 text-xs text-muted">
                      {r.days.length === 7 ? "Every day" : r.days.map((d) => DAY_NAMES[d]).join(", ")} · {r.startTime}–{r.endTime}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button disabled={pending} onClick={() => start(() => toggleRoute(r.id, !r.active))} className="rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50">
                      {r.active ? "Pause" : "Resume"}
                    </button>
                    <button disabled={pending} onClick={() => start(() => deleteRoute(r.id))} className="rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50">
                      Delete
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="rounded-2xl bg-white p-4 ring-1 ring-line @3xl:col-start-1 @3xl:row-span-2 @3xl:row-start-1">
          <p className="mb-3 font-semibold">Add a route you usually drive</p>
          <ActionForm
            key={formKey}
            action={saveRoute}
            className="space-y-3"
            onSuccess={() => {
              setFrom(null);
              setTo(null);
              setVia([]);
              setFormKey((k) => k + 1);
            }}
          >
            <input type="hidden" name="points" value={JSON.stringify(points)} />
            <Field label="From">
              <PlaceInput value={from} onChange={setFrom} cityId={cityId} dot="pickup" placeholder="Where your route starts" />
            </Field>
            {via.map((v, i) => (
              <Field key={i} label={`Via ${i + 1}`}>
                <div className="flex gap-2">
                  <div className="flex-1">
                    <PlaceInput value={v} onChange={(p) => setVia(via.map((x, j) => (j === i ? p : x)))} cityId={cityId} dot="stop" placeholder="Area you pass through" />
                  </div>
                  <button type="button" onClick={() => setVia(via.filter((_, j) => j !== i))} className="rounded-lg px-3 text-muted hover:bg-stone-100" aria-label="Remove">×</button>
                </div>
              </Field>
            ))}
            {via.length < 3 && (
              <button type="button" onClick={() => setVia([...via, null])} className="text-sm font-medium text-brand-700 hover:underline">
                + Add an area you pass through
              </button>
            )}
            <Field label="To">
              <PlaceInput value={to} onChange={setTo} cityId={cityId} dot="drop" placeholder="Where your route ends" />
            </Field>
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium">Days</legend>
              <div className="flex flex-wrap gap-1.5">
                {DAY_NAMES.map((d, i) => (
                  <label key={d} className="cursor-pointer rounded-lg bg-cream px-3 py-1.5 text-sm ring-1 ring-line has-[:checked]:bg-brand-600 has-[:checked]:text-white has-[:checked]:ring-brand-600">
                    <input type="checkbox" name="days" value={i} defaultChecked={i <= 4} className="sr-only" />
                    {d}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid grid-cols-2 gap-3">
              <Field label="From time">
                <input type="time" name="startTime" defaultValue="07:00" className={inputCls} />
              </Field>
              <Field label="To time">
                <input type="time" name="endTime" defaultValue="22:00" className={inputCls} />
              </Field>
            </div>
            <SubmitButton disabled={!from || !to} className="w-full">Save route</SubmitButton>
          </ActionForm>
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-line @3xl:col-start-2">
          <input
            type="checkbox"
            defaultChecked={acceptAnywhere}
            onChange={(e) => start(() => setAcceptAnywhere(e.target.checked))}
            className="mt-1 size-4 accent-brand-600"
          />
          <span>
            <span className="block text-sm font-medium">Also get requests anywhere in my city</span>
            <span className="block text-xs text-muted">Requests on your routes always come first. With this on, nearby and city-wide requests reach you too.</span>
          </span>
        </label>
      </div>
    </div>
  );
}
