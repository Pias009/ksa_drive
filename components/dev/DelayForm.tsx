import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, inputCls } from "@/components/ui";
import { saveDelays } from "@/lib/actions/dev";
import { TIMINGS, type TimingKey, type Timings } from "@/lib/timings";

function Delay({ k, value }: { k: TimingKey; value: number }) {
  const t = TIMINGS[k];
  const unit = t.unit === "s" ? "seconds" : "ms";
  return (
    <Field label={`${t.label} (${unit})`} hint={`${t.hint} ${t.min} to ${t.max}, default ${t.def}.`}>
      <input name={k} type="number" min={t.min} max={t.max} step={1} required defaultValue={value} className={inputCls} />
    </Field>
  );
}

export function DelayForm({ t }: { t: Timings }) {
  return (
    <Card className="p-5">
      <ActionForm action={saveDelays} className="space-y-6">
        <fieldset>
          <legend className="mb-3 font-semibold">GPS and live updates</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {(["gpsEverySec", "tripGpsSec", "mapRefreshSec", "ridePollSec", "feedPollSec", "bellPollSec"] as const).map((k) => <Delay key={k} k={k} value={t[k]} />)}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-3 font-semibold">Loading pages</legend>
          <label className="mb-4 flex cursor-pointer items-center justify-between gap-4 rounded-xl bg-cream px-4 py-3">
            <span>
              <span className="block text-sm font-semibold">{TIMINGS.loadingOn.label}</span>
              <span className="block text-xs text-muted">For passengers and chauffeurs. The admin and dev panels never show it.</span>
            </span>
            <input type="checkbox" name="loadingOn" defaultChecked={t.loadingOn === 1} className="size-6 accent-brand-600" />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            {(["loadingDelayMs", "loadingMinMs", "introMs"] as const).map((k) => <Delay key={k} k={k} value={t[k]} />)}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-3">
          <SubmitButton>Save delays</SubmitButton>
          <SubmitButton variant="secondary" name="useDefaults" value="1">Reset to defaults</SubmitButton>
        </div>
      </ActionForm>
    </Card>
  );
}
