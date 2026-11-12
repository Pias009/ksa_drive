import Link from "next/link";
import { ActionButton } from "@/components/admin/ActionButton";
import { FareConfigForm, FareSimulator, TrafficWindowForm } from "@/components/admin/FareAdmin";
import { Card, PageTitle } from "@/components/ui";
import { deleteTrafficWindow, resetCityFare, setHighTraffic } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { DAY_NAMES } from "@/lib/constants";
import { db } from "@/lib/db";
import { getFareConfig } from "@/lib/settings";
import { cn, parseJSON } from "@/lib/utils";

export const metadata = { title: "Fares & traffic" };

export default async function AdminFares({ searchParams }: PageProps<"/admin/fares">) {
  await requireAdmin();
  const sp = await searchParams;
  const cities = await db.city.findMany({ where: { enabled: true }, orderBy: { nameEn: "asc" }, include: { fares: true, traffic: true } });
  const cityId = typeof sp.city === "string" ? sp.city : "";
  const city = cities.find((c) => c.id === cityId) ?? null;
  const global = (await db.fareConfig.findFirst({ where: { cityId: null } })) ?? (await db.fareConfig.create({ data: {} }));
  const current = city ? await getFareConfig(city.id) : global;
  const hasOwn = Boolean(city?.fares.length);
  const categories = await db.carCategory.findMany({ where: { enabled: true }, orderBy: { sort: "asc" } });

  return (
    <div className="space-y-5">
      <PageTitle title="Fares & traffic" sub="The passenger's fare must stay between the min and max, which are calculated from these rates. Chauffeurs' offers must stay inside the same range." />

      <div className="flex flex-wrap gap-2">
        <Link href="?" className={cn("rounded-full px-3 py-1.5 text-sm ring-1", !city ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line")}>Global default</Link>
        {cities.map((c) => (
          <Link key={c.id} href={`?city=${c.id}`} className={cn("rounded-full px-3 py-1.5 text-sm ring-1", city?.id === c.id ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line")}>
            {c.nameEn}{c.fares.length ? " •" : ""}{c.fares[0]?.highTrafficNow ? " 🚦" : ""}
          </Link>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold">{city ? `${city.nameEn} rates` : "Global default rates"}</p>
                <p className="text-xs text-muted">{city ? (hasOwn ? "This city has its own rates." : "Using the global default. Saving creates city-specific rates.") : "Used by every city without its own rates."}</p>
              </div>
              {city && hasOwn && <ActionButton action={resetCityFare.bind(null, city.id)} variant="ghost" confirm="Use global rates?">Reset to global</ActionButton>}
            </div>
            <FareConfigForm key={city?.id ?? "global"} cityId={city?.id ?? null} cfg={current} />
          </Card>

          {city && (
            <Card className="p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">Traffic in {city.nameEn}</p>
                  <p className="text-xs text-muted">During these hours the fare is multiplied. The highest matching multiplier applies (Saudi time).</p>
                </div>
                <ActionButton
                  action={setHighTraffic.bind(null, city.id, !current.highTrafficNow)}
                  variant={current.highTrafficNow ? "danger" : "sand"}
                >
                  {current.highTrafficNow ? `🚦 High traffic ON (×${current.highTrafficMult}): turn off` : "Turn on “High traffic now”"}
                </ActionButton>
              </div>
              <ul className="mb-4 space-y-2">
                {city.traffic.length === 0 && <li className="text-sm text-muted">No peak windows yet.</li>}
                {city.traffic.map((w) => (
                  <li key={w.id} className="flex items-center justify-between rounded-xl bg-cream px-3 py-2 text-sm">
                    <span><b>{w.label}</b> · {parseJSON<number[]>(w.days, []).map((d) => DAY_NAMES[d]).join(", ")} · {w.start}–{w.end} · ×{w.multiplier}</span>
                    <ActionButton action={deleteTrafficWindow.bind(null, w.id)} variant="ghost" confirm="Delete?">Delete</ActionButton>
                  </li>
                ))}
              </ul>
              <TrafficWindowForm cityId={city.id} />
            </Card>
          )}
          {!city && <p className="text-sm text-muted">Select a city above to manage its traffic windows and “high traffic now” switch.</p>}
        </div>

        <div className="lg:sticky lg:top-20 lg:self-start">
          <Card className="p-5">
            <p className="mb-1 font-semibold">Fare simulator</p>
            <p className="mb-3 text-xs text-muted">Pick a trip to preview what passengers will see.</p>
            <FareSimulator categories={categories.map((c) => ({ id: c.id, name: c.name }))} />
          </Card>
        </div>
      </div>
    </div>
  );
}
