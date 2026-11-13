"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, inputCls } from "@/components/ui";
import { saveCar } from "@/lib/actions/driver";

type Cat = { id: string; name: string; minSeats: number };
type Car = {
  carMake: string | null; carModel: string | null; carYear: number | null; carColor: string | null;
  plateNumber: string | null; categoryId: string | null; seats: number;
};

export function CarForm({ car, categories, next, submitLabel, warnReview }: { car: Car; categories: Cat[]; next?: string; submitLabel: string; warnReview?: boolean }) {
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
      {warnReview && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Changing car details sends your account back for admin review. You can&apos;t take rides until it&apos;s approved again.</p>}
      <SubmitButton size="lg" className="w-full">{submitLabel}</SubmitButton>
    </ActionForm>
  );
}
