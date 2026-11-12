"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, inputCls } from "@/components/ui";
import { saveCar } from "@/lib/actions/driver";

type Cat = { id: string; name: string; minSeats: number };
type Svc = { key: string; label: string };
type Car = {
  carMake: string | null; carModel: string | null; carYear: number | null; carColor: string | null;
  plateNumber: string | null; categoryId: string | null; seats: number; hasAC: boolean; services: string;
};

export function CarForm({ car, categories, services, next, submitLabel, warnReview }: { car: Car; categories: Cat[]; services: Svc[]; next?: string; submitLabel: string; warnReview?: boolean }) {
  const selected: string[] = JSON.parse(car.services || "[]");
  return (
    <ActionForm action={saveCar} className="space-y-5">
      {next && <input type="hidden" name="next" value={next} />}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Make">
          <input name="carMake" required defaultValue={car.carMake ?? ""} className={inputCls} placeholder="Toyota" />
        </Field>
        <Field label="Model">
          <input name="carModel" required defaultValue={car.carModel ?? ""} className={inputCls} placeholder="Camry" />
        </Field>
        <Field label="Year">
          <input name="carYear" type="number" required min={2005} defaultValue={car.carYear ?? ""} className={inputCls} placeholder="2022" />
        </Field>
        <Field label="Colour">
          <input name="carColor" required defaultValue={car.carColor ?? ""} className={inputCls} placeholder="White" />
        </Field>
      </div>
      <Field label="Car number (plate)" hint="3 letters + up to 4 digits, as on the plate, e.g. ABJ 4821">
        <input name="plateNumber" required defaultValue={car.plateNumber ?? ""} className={`${inputCls} font-mono uppercase tracking-widest`} placeholder="ABJ 4821" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Category">
          <select name="categoryId" required defaultValue={car.categoryId ?? ""} className={inputCls}>
            <option value="" disabled>Choose…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.minSeats}+ seats)</option>
            ))}
          </select>
        </Field>
        <Field label="Passenger seats">
          <input name="seats" type="number" min={1} max={14} required defaultValue={car.seats} className={inputCls} />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Air conditioning</legend>
        <div className="grid grid-cols-2 gap-2">
          {[
            ["yes", "AC", "❄"],
            ["no", "Non-AC", "☀"],
          ].map(([v, l, i]) => (
            <label key={v} className="flex cursor-pointer items-center gap-2 rounded-xl bg-white px-4 py-3 ring-1 ring-line has-[:checked]:bg-brand-50 has-[:checked]:ring-2 has-[:checked]:ring-brand-500">
              <input type="radio" name="hasAC" value={v} defaultChecked={(v === "yes") === car.hasAC} className="accent-brand-600" />
              <span>{i}</span> <span className="text-sm font-medium">{l}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Other services you offer</legend>
        <div className="grid grid-cols-2 gap-2">
          {services.map((s) => (
            <label key={s.key} className="flex cursor-pointer items-center gap-2 rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-line has-[:checked]:bg-brand-50 has-[:checked]:ring-brand-400">
              <input type="checkbox" name="services" value={s.key} defaultChecked={selected.includes(s.key)} className="accent-brand-600" />
              {s.label}
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-muted">“Women-only rides” requests only go to female chauffeurs.</p>
      </fieldset>
      {warnReview && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Changing car details sends your account back for admin review. You can&apos;t take rides until it&apos;s approved again.</p>}
      <SubmitButton size="lg" className="w-full">{submitLabel}</SubmitButton>
    </ActionForm>
  );
}
