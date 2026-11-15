import Link from "next/link";
import { FareSimulator, IntercityForm } from "@/components/admin/FareAdmin";
import { INTERCITY_WHERE, TripBookings } from "@/components/admin/TripBookings";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Card, PageTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { getIntercityRates, getSettings } from "@/lib/settings";
import { leadLabel } from "@/lib/utils";

export const metadata = { title: "City to city trips" };

/**
 * City to city trips (stops in more than one city): one country-wide price list (base, minimum, waiting, per-km
 * bands and car-type multipliers), a fare preview and every city to city booking. Same prices as Fares & traffic →
 * City to city.
 */
export default async function IntercityAdmin() {
  await requireAdmin();
  const [s, rates, categories] = await Promise.all([
    getSettings(),
    getIntercityRates(),
    db.carCategory.findMany({ where: { enabled: true }, orderBy: { sort: "asc" } }),
  ]);
  const cats = categories.map((c) => ({ id: c.id, name: c.name, multiplier: c.multiplier }));

  return (
    <div className="space-y-6">
      <LiveRefresh seconds={15} />
      <PageTitle
        title="City to city trips"
        sub={`Trips whose stops are in different cities. One price list for the whole country. Passengers book at least ${leadLabel(s.intercityMinLeadMin)} ahead (Booking rules). Changes apply to new bookings immediately.`}
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          <Card className="p-5">
            <p className="font-semibold">City to city prices</p>
            <p className="mb-4 text-xs text-muted">Fare = base + distance bands (charged progressively) + extra stops + breaks, × car type, at least the minimum.</p>
            <IntercityForm rates={rates} cats={cats} />
          </Card>
          <p className="text-xs text-muted">
            VAT, commission and the allowed fare range: <Link href="/admin/fares?tab=incity" className="text-brand-700 underline">Fares &amp; traffic → In-city rides → General settings</Link>.
          </p>
        </div>
        <div className="lg:sticky lg:top-20 lg:self-start">
          <Card className="p-5">
            <p className="mb-1 font-semibold">Fare preview</p>
            <p className="mb-3 text-xs text-muted">Pick places in two cities to see what passengers pay.</p>
            <FareSimulator categories={cats.map((c) => ({ id: c.id, name: c.name }))} />
          </Card>
        </div>
      </div>

      <h2 className="border-t border-line pt-6 text-lg font-semibold">City to city bookings</h2>
      <TripBookings where={INTERCITY_WHERE} />
    </div>
  );
}
