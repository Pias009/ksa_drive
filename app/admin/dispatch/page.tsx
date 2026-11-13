import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, inputCls, PageTitle } from "@/components/ui";
import { leadLabel } from "@/lib/utils";
import { saveDispatch } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Booking rules" };

const GROUPS = [
  {
    title: "Booking time",
    desc: "How far ahead passengers must book.",
    fields: [
      ["riyadhMinLeadMin", "Inside Riyadh: minimum minutes", "120 = book at least 2 hours ahead"],
      ["hourlyMinLeadMin", "Hourly booking: minimum minutes", "120 = book at least 2 hours ahead"],
      ["minLeadMin", "Other trips inside one city: minimum minutes", "120 = book at least 2 hours ahead"],
      ["intercityMinLeadMin", "City to city: minimum minutes", "1440 = book at least 1 day ahead"],
    ],
  },
  {
    title: "Hourly chauffeur",
    desc: "Passengers book a car and chauffeur by the hour from one pickup place.",
    fields: [
      ["hourlyRate", "Rate per hour (SAR, before VAT)", "Multiplied by the car type (Economy / Business / SUV); VAT and the fare range apply as for trips"],
      ["hourlyMinHours", "Shortest booking (hours)", "Passengers choose from this many hours"],
      ["hourlyMaxHours", "Longest booking (hours)", "Up to this many hours"],
    ],
  },
  {
    title: "Waiting & arrival",
    desc: "Waiting at pickup is charged at each car type's waiting rate (Fares & traffic) and added when the chauffeur ends the trip.",
    fields: [
      ["waitFreeMin", "Free waiting (minutes)", "Counted from the later of pickup time and the chauffeur's arrival"],
      ["arriveRadiusM", "“Arrived” distance (metres)", "The chauffeur's phone must be this close to an exact pickup pin; without a pin the district centre counts with up to 2 km"],
    ],
  },
  {
    title: "Assigning chauffeurs",
    desc: "Every booking comes to the admin panel first. Admins assign a chauffeur; the chauffeur accepts or declines.",
    fields: [
      ["driverAcceptMin", "Chauffeur must accept within (minutes)", "After this the booking returns to the queue"],
      ["routeRadiusKm", "Route match radius (km)", "Chauffeur's saved route counts as a match if pickup and drop-off are this close"],
      ["nearKm", "“Near pickup” radius (km)", "Shown as a badge in chauffeur suggestions"],
    ],
  },
  {
    title: "Trips & safety",
    desc: "",
    fields: [
      ["maxDestinations", "Max destinations per trip", ""],
      ["codeMaxAttempts", "Pickup code attempts", "Wrong tries before the code locks"],
      ["offlineAfterMin", "Auto-offline after (minutes)", "Chauffeurs who close the app go offline"],
    ],
  },
] as const;

export default async function DispatchPage() {
  await requireAdmin();
  const s = await getSettings();
  return (
    <div className="max-w-3xl">
      <PageTitle title="Booking rules" sub="Booking lead times and how chauffeurs are assigned." />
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
          <b>How it works:</b> passengers book rides inside Riyadh at least {leadLabel(s.riyadhMinLeadMin)} ahead, hourly bookings {leadLabel(s.hourlyMinLeadMin)} ahead,
          other trips inside a city {leadLabel(s.minLeadMin)} ahead, and city to city trips {leadLabel(s.intercityMinLeadMin)} ahead. The booking appears under
          “Bookings”. The admin assigns a chauffeur (active chauffeurs first, best rating first). The chauffeur has {s.driverAcceptMin} min to accept; if not, the booking returns to the queue.
          After the ride the passenger must rate it before booking again.
        </Card>
        <SubmitButton size="lg">Save rules</SubmitButton>
      </ActionForm>
    </div>
  );
}
