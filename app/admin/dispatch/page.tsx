import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, inputCls, PageTitle } from "@/components/ui";
import { saveDispatch } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Booking rules" };

const GROUPS = [
  {
    title: "Booking time",
    desc: "How far ahead passengers must book.",
    fields: [
      ["minLeadMin", "Normal trips: minimum minutes before pickup", "60 = book at least 1 hour ahead"],
      ["riyadhMinLeadMin", "Riyadh district to district: minimum minutes", "Passengers get quick options 10 / 20 / 30 min (only those ≥ this)"],
    ],
  },
  {
    title: "Assigning drivers",
    desc: "Every booking comes to the admin panel first. Admins assign a driver; the driver accepts or declines.",
    fields: [
      ["driverAcceptMin", "Driver must accept within (minutes)", "After this the booking returns to the queue"],
      ["routeRadiusKm", "Route match radius (km)", "Driver's saved route counts as a match if pickup and drop-off are this close"],
      ["nearKm", "“Near pickup” radius (km)", "Shown as a badge in driver suggestions"],
    ],
  },
  {
    title: "Trips & safety",
    desc: "",
    fields: [
      ["maxDestinations", "Max destinations per trip", ""],
      ["codeMaxAttempts", "Pickup code attempts", "Wrong tries before the code locks"],
      ["offlineAfterMin", "Auto-offline after (minutes)", "Drivers who close the app go offline"],
    ],
  },
] as const;

export default async function DispatchPage() {
  await requireAdmin();
  const s = await getSettings();
  return (
    <div className="max-w-3xl">
      <PageTitle title="Booking rules" sub="Booking lead times and how drivers are assigned." />
      <ActionForm action={saveDispatch} className="space-y-5">
        {GROUPS.map((g) => (
          <Card key={g.title} className="p-5">
            <p className="font-semibold">{g.title}</p>
            {g.desc && <p className="text-xs text-muted">{g.desc}</p>}
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {g.fields.map(([k, label, hint]) => (
                <Field key={k} label={label} hint={hint}>
                  <input name={k} type="number" step="any" min="0" required defaultValue={s[k as keyof typeof s]} className={inputCls} />
                </Field>
              ))}
            </div>
          </Card>
        ))}
        <Card className="bg-brand-50 p-4 text-sm text-brand-900 ring-brand-100">
          <b>How it works:</b> passengers book at least {s.minLeadMin} min ahead ({s.riyadhMinLeadMin} min for Riyadh district-to-district trips). The booking appears under
          “Bookings”. The admin assigns a driver (active drivers first, best rating first). The driver has {s.driverAcceptMin} min to accept; if not, the booking returns to the queue.
          After the ride the passenger must rate it before booking again.
        </Card>
        <SubmitButton size="lg">Save rules</SubmitButton>
      </ActionForm>
    </div>
  );
}
