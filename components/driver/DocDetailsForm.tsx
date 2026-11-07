"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, inputCls } from "@/components/ui";
import { saveDocDetails } from "@/lib/actions/driver";

type D = { nationalId: string | null; licenseNo: string | null; licenseExpiry: string | null; registrationNo: string | null; insuranceExpiry: string | null };

export function DocDetailsForm({ d, next, submitLabel }: { d: D; next?: string; submitLabel: string }) {
  return (
    <ActionForm action={saveDocDetails} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}
      <Field label="National ID / Iqama number">
        <input name="nationalId" required inputMode="numeric" maxLength={10} defaultValue={d.nationalId ?? ""} className={`${inputCls} font-mono`} placeholder="1XXXXXXXXX" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Driving licence number">
          <input name="licenseNo" required defaultValue={d.licenseNo ?? ""} className={`${inputCls} font-mono`} />
        </Field>
        <Field label="Licence expiry">
          <input name="licenseExpiry" type="date" required defaultValue={d.licenseExpiry ?? ""} className={inputCls} />
        </Field>
        <Field label="Istimara number">
          <input name="registrationNo" required defaultValue={d.registrationNo ?? ""} className={`${inputCls} font-mono`} />
        </Field>
        <Field label="Insurance expiry (optional)">
          <input name="insuranceExpiry" type="date" defaultValue={d.insuranceExpiry ?? ""} className={inputCls} />
        </Field>
      </div>
      <SubmitButton size="lg" className="w-full">{submitLabel}</SubmitButton>
    </ActionForm>
  );
}
