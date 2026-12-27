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
      ["minLeadMin", "Other trips inside one city: minimum minutes", "120 = book at least 2 hours ahead"],
      ["intercityMinLeadMin", "City to city: minimum minutes", "1440 = book at least 1 day ahead"],
    ],
  },
  {
    title: "Booking fees",
    desc: "A flat fee in SAR, before VAT, added on top of the price of each new booking. 0 = no fee. The hourly minimum charge is set on Hourly bookings.",
    fields: [
      ["bookingFeeIntercity", "City to city (SAR)", ""],
      ["bookingFeeInCity", "Inside one city (SAR)", ""],
      ["bookingFeeHourly", "Hourly (SAR)", ""],
    ],
  },
  {
    title: "Waiting, overtime, extra distance & arrival",
    desc: "Waiting at pickup and overtime are added when the chauffeur ends the trip. Overtime: hourly bookings at the hourly rate (× car type, + VAT) per started block set on Hourly bookings, other trips per minute at the car type's waiting rate (Fares & traffic). Extra distance: when the car drives on after the drop-off, every metre costs the trip fee ÷ the trip distance.",
    fields: [
      ["waitFreeMin", "Free waiting (minutes)", "Counted from the later of pickup time and the chauffeur's arrival"],
      ["overtimeGraceMin", "Free time after booked time (minutes)", "After the booked hours (hourly) or the trip estimate + extensions end; overtime is counted after this until the chauffeur ends the trip"],
      ["extraFreeM", "Free distance around the drop-off (metres)", "Further away than this the drive counts as past the drop-off: the passenger is told, and it is shown on the map and in the fare. The kilometres themselves are on the meter from start to end. Minimum 100"],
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
      ["offlineAfterMin", "Auto-offline after (minutes)", "Chauffeurs who close the app go offline"],
    ],
  },
] as const;

export default async function DispatchPage() {
  await requireAdmin();
  const s = await getSettings();
  return (
    <div>
      <PageTitle title="Booking rules" sub="Booking lead times and how chauffeurs are assigned." />
      <ActionForm action={saveDispatch} className="space-y-4">
        <div className="grid gap-4 xl:grid-cols-2 xl:[&>:last-child:nth-child(odd)]:col-span-2">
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
        </div>
        <Card className="bg-brand-50 p-4 text-sm text-brand-900 ring-brand-100">
          <b>How it works:</b> passengers book rides inside Riyadh at least {leadLabel(s.riyadhMinLeadMin)} ahead, hourly bookings {leadLabel(s.hourlyMinLeadMin)} ahead (set on <a href="/admin/hourly" className="underline">Hourly bookings</a>),
          other trips inside a city {leadLabel(s.minLeadMin)} ahead, and city to city trips {leadLabel(s.intercityMinLeadMin)} ahead. The booking appears under
          “Bookings”. The admin assigns a chauffeur (active chauffeurs first, best rating first). The chauffeur has {s.driverAcceptMin} min to accept; if not, the booking returns to the queue.
          After the ride the passenger must rate it before booking again.
        </Card>
        <SubmitButton size="lg">Save rules</SubmitButton>
      </ActionForm>
    </div>
  );
}
