import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, inputCls } from "@/components/ui";
import { saveHourly } from "@/lib/actions/admin";
import type { getSettings } from "@/lib/settings";
import { leadLabel } from "@/lib/utils";

type Settings = Awaited<ReturnType<typeof getSettings>>;

/** Hourly chauffeur switch, rate and limits. Used on Admin → Hourly bookings and Fares & traffic → Hourly. */
export function HourlySettingsForm({ s }: { s: Settings }) {
  const on = s.hourlyEnabled !== 0;
  return (
    <ActionForm action={saveHourly} className="space-y-4">
      <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl bg-cream px-4 py-3">
        <span>
          <span className="block text-sm font-semibold">Passengers can book hourly</span>
          <span className="block text-xs text-muted">Off hides the Hourly option in the app. Existing bookings stay.</span>
        </span>
        <input type="checkbox" name="hourlyEnabled" defaultChecked={on} className="size-6 accent-brand-600" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Rate per hour (SAR)" hint="Before VAT, Economy price">
          <input name="hourlyRate" type="number" min={1} step="any" required defaultValue={s.hourlyRate} className={inputCls} />
        </Field>
        <Field label="Minimum charge (SAR)" hint="Before VAT. No hourly booking costs less">
          <input name="hourlyMinCharge" type="number" min={0} step="any" required defaultValue={s.hourlyMinCharge} className={inputCls} />
        </Field>
        <Field label="Extra time charged per (minutes)" hint="60 = every started hour · 30 = half hours · 1 = by the minute">
          <input name="hourlyOvertimeStepMin" type="number" min={1} max={240} required defaultValue={s.hourlyOvertimeStepMin} className={inputCls} />
        </Field>
        <Field label="Book ahead (minutes)" hint={`Now: ${leadLabel(s.hourlyMinLeadMin)}`}>
          <input name="hourlyMinLeadMin" type="number" min={0} required defaultValue={s.hourlyMinLeadMin} className={inputCls} />
        </Field>
        <Field label="Shortest booking (hours)">
          <input name="hourlyMinHours" type="number" min={1} max={24} required defaultValue={s.hourlyMinHours} className={inputCls} />
        </Field>
        <Field label="Longest booking (hours)">
          <input name="hourlyMaxHours" type="number" min={1} max={24} required defaultValue={s.hourlyMaxHours} className={inputCls} />
        </Field>
      </div>
      <SubmitButton>Save hourly settings</SubmitButton>
    </ActionForm>
  );
}
