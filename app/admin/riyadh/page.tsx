import Link from "next/link";
import { ActionButton } from "@/components/admin/ActionButton";
import { CategoryFareForm, FareSimulator, TrafficWindowForm } from "@/components/admin/FareAdmin";
import { RIYADH_WHERE, TripBookings } from "@/components/admin/TripBookings";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Card, PageTitle, StatusPill } from "@/components/ui";
import { deleteTrafficWindow, resetCategoryFares, setHighTraffic } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { DAY_NAMES } from "@/lib/constants";
import { db } from "@/lib/db";
import type { CategoryRates } from "@/lib/fare";
import { getRiyadh } from "@/lib/riyadh";
import { getCategoryRates, getFareConfig, getSettings } from "@/lib/settings";
import { leadLabel, parseJSON } from "@/lib/utils";

export const metadata = { title: "Inside Riyadh trips" };

/**
 * Inside Riyadh trips (every stop in Riyadh): the price per car type, Riyadh's traffic hours, a fare preview and every
 * inside-Riyadh booking. The same prices are also under Fares & traffic → In-city rides → Riyadh.
 */
export default async function RiyadhAdmin() {
  await requireAdmin();
  const riyadh = await getRiyadh();
  if (!riyadh) {
    return (
      <div className="space-y-4">
        <PageTitle title="Inside Riyadh trips" />
        <p className="text-sm text-muted">There is no city called Riyadh yet. Add it in <Link href="/admin/catalog" className="text-brand-700 underline">Cities &amp; catalogue</Link>.</p>
      </div>
    );
  }
  const [s, cfg, rateMap, own, traffic, categories] = await Promise.all([
    getSettings(),
    getFareConfig(riyadh.id),
    getCategoryRates(riyadh.id),
    db.categoryFare.count({ where: { cityId: riyadh.id } }),
    db.trafficWindow.findMany({ where: { cityId: riyadh.id } }),
    db.carCategory.findMany({ where: { enabled: true }, orderBy: { sort: "asc" } }),
  ]);
  const rates = Object.fromEntries(rateMap.entries()) as Record<string, CategoryRates>;
  const cats = categories.map((c) => ({ id: c.id, name: c.name }));
  const on = riyadh.enabled;

  return (
    <div className="space-y-6">
      <LiveRefresh seconds={15} />
      <PageTitle
        title="Inside Riyadh trips"
        sub={`Trips where every stop is in Riyadh. Passengers book at least ${leadLabel(s.riyadhMinLeadMin)} ahead (Booking rules). Changes apply to new bookings immediately.`}
        action={<StatusPill status={on ? "ON" : "OFF"} label={on ? "Riyadh is taking bookings" : "Riyadh is switched off"} tone={on ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"} />}
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold">Riyadh prices per car type</p>
                <p className="text-xs text-muted">{own ? "Riyadh has its own prices." : "Riyadh uses the default in-city prices now. Saving here gives Riyadh its own."} Fare = base + km × per km (at least the minimum), plus waiting and traffic.</p>
              </div>
              {own > 0 && <ActionButton action={resetCategoryFares.bind(null, riyadh.id)} variant="ghost" confirm="Use the default in-city prices for Riyadh?">Use default</ActionButton>}
            </div>
            <CategoryFareForm key={`riyadh-${riyadh.id}`} cityId={riyadh.id} cats={cats} rates={rates} />
          </Card>

          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">Traffic in Riyadh</p>
                <p className="text-xs text-muted">During these hours trips are slower by the multiplier; each extra minute costs the car type&apos;s traffic charge (Saudi time).</p>
              </div>
              <ActionButton action={setHighTraffic.bind(null, riyadh.id, !cfg.highTrafficNow)} variant={cfg.highTrafficNow ? "danger" : "sand"}>
                {cfg.highTrafficNow ? `🚦 High traffic ON (×${cfg.highTrafficMult}): turn off` : "Turn on “High traffic now”"}
              </ActionButton>
            </div>
            <ul className="mb-4 space-y-2">
              {traffic.length === 0 && <li className="text-sm text-muted">No peak windows yet.</li>}
              {traffic.map((w) => (
                <li key={w.id} className="flex items-center justify-between rounded-xl bg-cream px-3 py-2 text-sm">
                  <span>
                    <b>{w.label}</b> · {parseJSON<number[]>(w.days, []).map((d) => DAY_NAMES[d]).join(", ")} · {w.start}–{w.end} · ×{w.multiplier}
                  </span>
                  <ActionButton action={deleteTrafficWindow.bind(null, w.id)} variant="ghost" confirm="Delete?">Delete</ActionButton>
                </li>
              ))}
            </ul>
            <TrafficWindowForm cityId={riyadh.id} />
          </Card>
          <p className="text-xs text-muted">
            VAT, commission and the allowed fare range: <Link href={`/admin/fares?tab=incity&city=${riyadh.id}`} className="text-brand-700 underline">Fares &amp; traffic → In-city rides → Riyadh</Link>. Service area: <Link href={`/admin/fares?tab=zones&city=${riyadh.id}`} className="text-brand-700 underline">Service zones</Link>.
          </p>
        </div>
        <div className="lg:sticky lg:top-20 lg:self-start">
          <Card className="p-5">
            <p className="mb-1 font-semibold">Fare preview</p>
            <p className="mb-3 text-xs text-muted">Pick two Riyadh places to see what passengers pay.</p>
            <FareSimulator categories={cats} />
          </Card>
        </div>
      </div>

      <h2 className="border-t border-line pt-6 text-lg font-semibold">Inside Riyadh bookings</h2>
      <TripBookings where={RIYADH_WHERE} />
    </div>
  );
}
