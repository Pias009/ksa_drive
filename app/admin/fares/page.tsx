import Link from "next/link";
import { ActionButton } from "@/components/admin/ActionButton";
import { CategoryFareForm, FareConfigForm, FareSimulator, IntercityForm, TrafficWindowForm, ZoneManager } from "@/components/admin/FareAdmin";
import { Card, PageTitle } from "@/components/ui";
import { deleteTrafficWindow, resetCategoryFares, resetCityFare, setHighTraffic, toggleCity } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { DAY_NAMES } from "@/lib/constants";
import { db } from "@/lib/db";
import type { CategoryRates } from "@/lib/fare";
import { getCategoryRates, getFareConfig, getIntercityRates } from "@/lib/settings";
import { cn, parseJSON } from "@/lib/utils";

export const metadata = { title: "Fares & traffic" };

const TABS = [
  { key: "zones", label: "Service zones" },
  { key: "incity", label: "In-city rides" },
  { key: "intercity", label: "City to city" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export default async function AdminFares({ searchParams }: PageProps<"/admin/fares">) {
  await requireAdmin();
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as Tab) : "zones";
  const cities = await db.city.findMany({
    orderBy: { nameEn: "asc" },
    include: { fares: true, traffic: true, zones: { orderBy: { createdAt: "asc" } }, categoryFares: { select: { id: true } } },
  });
  const cityId = typeof sp.city === "string" ? sp.city : "";
  const categories = await db.carCategory.findMany({ where: { enabled: true }, orderBy: { sort: "asc" } });
  const cats = categories.map((c) => ({ id: c.id, name: c.name, multiplier: c.multiplier }));
  const href = (q: Record<string, string>) => `?${new URLSearchParams({ tab, ...(cityId ? { city: cityId } : {}), ...q })}`;

  return (
    <div className="space-y-5">
      <PageTitle title="Fares & traffic" sub="Where you serve, what each car type costs inside a city, and what trips between cities cost. Changes apply to new bookings immediately." />

      <nav aria-label="Fare sections" className="flex flex-wrap gap-1 rounded-2xl bg-white p-1 ring-1 ring-line">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`?${new URLSearchParams({ tab: t.key, ...(cityId && t.key !== "intercity" ? { city: cityId } : {}) })}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn("flex-1 rounded-xl px-4 py-2.5 text-center text-sm font-semibold transition", tab === t.key ? "bg-brand-600 text-white shadow" : "text-muted hover:bg-cream hover:text-ink")}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "zones" && <ZonesTab cities={cities} cityId={cityId} href={href} />}
      {tab === "incity" && <InCityTab cities={cities} cityId={cityId} href={href} cats={cats} />}
      {tab === "intercity" && (
        <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
          <Card className="p-5">
            <p className="font-semibold">City to city rides</p>
            <p className="mb-4 text-xs text-muted">Any trip whose stops are in different cities. One price list for the whole country.</p>
            <IntercityForm rates={await getIntercityRates()} cats={cats} />
          </Card>
          <Simulator cats={cats} />
        </div>
      )}
    </div>
  );
}

type CityRow = Awaited<ReturnType<typeof db.city.findMany<{ include: { fares: true; traffic: true; zones: true; categoryFares: { select: { id: true } } } }>>>[number];
type Href = (q: Record<string, string>) => string;

/** Central control: every city with an on/off switch and its zones on a map. */
function ZonesTab({ cities, cityId, href }: { cities: CityRow[]; cityId: string; href: Href }) {
  const city = cities.find((c) => c.id === cityId) ?? cities.find((c) => c.nameEn === "Riyadh") ?? cities[0];
  if (!city) return <p className="text-sm text-muted">No cities yet. Add one in Cities &amp; catalogue.</p>;
  return (
    <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
      <Card className="self-start p-2">
        <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-muted">Cities</p>
        <ul>
          {cities.map((c) => {
            const active = c.zones.filter((z) => z.enabled).length;
            const served = c.enabled && active > 0;
            return (
              <li key={c.id} className={cn("flex items-center gap-2 rounded-xl px-3 py-2", c.id === city.id && "bg-brand-50")}>
                <span className={cn("size-2 shrink-0 rounded-full", served ? "bg-emerald-500" : "bg-stone-300")} aria-hidden />
                <Link href={href({ city: c.id })} className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{c.nameEn}</span>
                  <span className="block text-xs text-muted">{!c.enabled ? "City off" : active ? `${active} active zone${active > 1 ? "s" : ""}` : "No active zone"}</span>
                </Link>
                <ActionButton action={toggleCity.bind(null, c.id, !c.enabled)} variant={c.enabled ? "ghost" : "sand"} confirm={c.enabled ? `Stop all bookings in ${c.nameEn}?` : undefined}>
                  {c.enabled ? "Turn off" : "Turn on"}
                </ActionButton>
              </li>
            );
          })}
        </ul>
        <p className="px-3 pb-2 pt-3 text-xs text-muted">
          A city takes bookings only when it&apos;s on <b>and</b> the pickup, every stop and the drop-off are inside one of its active zones. New cities: <Link href="/admin/catalog" className="text-brand-700 underline">Cities &amp; catalogue</Link>.
        </p>
      </Card>

      <Card className="p-5">
        <div className="mb-4">
          <p className="font-semibold">{city.nameEn} service zones</p>
          <p className="text-xs text-muted">Bookings outside these circles are refused, and the pickup pin can&apos;t be dropped outside them.</p>
        </div>
        <ZoneManager
          key={city.id}
          city={{ id: city.id, nameEn: city.nameEn, lat: city.lat, lng: city.lng, enabled: city.enabled }}
          zones={city.zones.map((z) => ({ id: z.id, name: z.name, lat: z.lat, lng: z.lng, radiusKm: z.radiusKm, enabled: z.enabled }))}
        />
      </Card>
    </div>
  );
}

/** Per car type in-city prices (default + per city), general city settings and traffic windows. */
async function InCityTab({ cities, cityId, href, cats }: { cities: CityRow[]; cityId: string; href: Href; cats: { id: string; name: string; multiplier: number }[] }) {
  const enabled = cities.filter((c) => c.enabled);
  const city = enabled.find((c) => c.id === cityId) ?? null;
  const rates = Object.fromEntries((await getCategoryRates(city?.id ?? null)).entries()) as Record<string, CategoryRates>;
  const global = (await db.fareConfig.findFirst({ where: { cityId: null } })) ?? (await db.fareConfig.create({ data: {} }));
  const current = city ? await getFareConfig(city.id) : global;
  const ownCats = Boolean(city?.categoryFares.length);
  const ownGeneral = Boolean(city?.fares.length);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Link href={href({ city: "" })} className={cn("rounded-full px-3 py-1.5 text-sm ring-1", !city ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line")}>Default (all cities)</Link>
        {enabled.map((c) => (
          <Link key={c.id} href={href({ city: c.id })} className={cn("rounded-full px-3 py-1.5 text-sm ring-1", city?.id === c.id ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line")}>
            {c.nameEn}
            {c.categoryFares.length ? " •" : ""}
            {c.fares[0]?.highTrafficNow ? " 🚦" : ""}
          </Link>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold">{city ? `In-city rides in ${city.nameEn}` : "In-city rides: default prices"}</p>
                <p className="text-xs text-muted">
                  {city ? (ownCats ? "This city has its own prices (• in the list)." : "Using the default prices. Saving here gives this city its own.") : "Used by every city without its own prices."}
                </p>
              </div>
              {city && ownCats && <ActionButton action={resetCategoryFares.bind(null, city.id)} variant="ghost" confirm="Use the default prices for this city?">Use default</ActionButton>}
            </div>
            <CategoryFareForm key={`cat-${city?.id ?? "default"}`} cityId={city?.id ?? null} cats={cats} rates={rates} />
          </Card>

          {city && (
            <Card className="p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">Traffic in {city.nameEn}</p>
                  <p className="text-xs text-muted">During these hours trips are slower by the multiplier; each extra minute costs the car type&apos;s traffic charge. The highest matching window applies (Saudi time).</p>
                </div>
                <ActionButton action={setHighTraffic.bind(null, city.id, !current.highTrafficNow)} variant={current.highTrafficNow ? "danger" : "sand"}>
                  {current.highTrafficNow ? `🚦 High traffic ON (×${current.highTrafficMult}): turn off` : "Turn on “High traffic now”"}
                </ActionButton>
              </div>
              <ul className="mb-4 space-y-2">
                {city.traffic.length === 0 && <li className="text-sm text-muted">No peak windows yet.</li>}
                {city.traffic.map((w) => (
                  <li key={w.id} className="flex items-center justify-between rounded-xl bg-cream px-3 py-2 text-sm">
                    <span>
                      <b>{w.label}</b> · {parseJSON<number[]>(w.days, []).map((d) => DAY_NAMES[d]).join(", ")} · {w.start}–{w.end} · ×{w.multiplier}
                    </span>
                    <ActionButton action={deleteTrafficWindow.bind(null, w.id)} variant="ghost" confirm="Delete?">Delete</ActionButton>
                  </li>
                ))}
              </ul>
              <TrafficWindowForm cityId={city.id} />
            </Card>
          )}

          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold">{city ? `General settings · ${city.nameEn}` : "General settings · default"}</p>
                <p className="text-xs text-muted">Extra stops, allowed fare range, VAT and commission.{city && !ownGeneral ? " Using the default; saving gives this city its own." : ""}</p>
              </div>
              {city && ownGeneral && <ActionButton action={resetCityFare.bind(null, city.id)} variant="ghost" confirm="Use the default settings?">Use default</ActionButton>}
            </div>
            <FareConfigForm key={`gen-${city?.id ?? "default"}`} cityId={city?.id ?? null} cfg={current} />
          </Card>
          {!city && <p className="text-sm text-muted">Select a city above to manage its traffic windows and “high traffic now” switch.</p>}
        </div>
        <Simulator cats={cats} />
      </div>
    </div>
  );
}

function Simulator({ cats }: { cats: { id: string; name: string }[] }) {
  return (
    <div className="lg:sticky lg:top-20 lg:self-start">
      <Card className="p-5">
        <p className="mb-1 font-semibold">Fare simulator</p>
        <p className="mb-3 text-xs text-muted">Pick a trip to preview what passengers will see. Pick places in two cities to test city to city.</p>
        <FareSimulator categories={cats.map((c) => ({ id: c.id, name: c.name }))} />
      </Card>
    </div>
  );
}
