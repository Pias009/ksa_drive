import { ActionButton } from "@/components/admin/ActionButton";
import { CategoryRow } from "@/components/admin/CategoryRow";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, inputCls, PageTitle } from "@/components/ui";
import { addCity, addService, toggleCity, toggleService } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata = { title: "Cities & catalogue" };

export default async function CatalogPage() {
  await requireAdmin();
  const [cities, categories, services] = await Promise.all([
    db.city.findMany({ orderBy: { nameEn: "asc" }, include: { _count: { select: { places: true, users: true, rides: true } } } }),
    db.carCategory.findMany({ orderBy: { sort: "asc" } }),
    db.service.findMany({ orderBy: { label: "asc" } }),
  ]);
  return (
    <div className="space-y-6">
      <PageTitle title="Cities & catalogue" sub="Service cities, car categories and extra services." />

      <Card className="overflow-x-auto">
        <p className="px-5 pt-4 font-semibold">Cities</p>
        <table className="mt-2 w-full sm:min-w-[560px] text-sm stack-sm">
          <thead className="bg-cream text-left text-xs text-muted"><tr><th className="px-5 py-2">City</th><th className="px-4">Places</th><th className="px-4">Users</th><th className="px-4">Rides</th><th className="px-4">Status</th></tr></thead>
          <tbody>
            {cities.map((c) => (
              <tr key={c.id} className="border-t border-line">
                <td data-label="" className="px-5 py-2"><b>{c.nameEn}</b> <span className="text-muted">{c.nameAr}</span></td>
                <td data-label="Places" className="px-4">{c._count.places}</td>
                <td data-label="Users" className="px-4">{c._count.users}</td>
                <td data-label="Rides" className="px-4">{c._count.rides}</td>
                <td data-label="Status" className="px-4 py-2">
                  <ActionButton action={toggleCity.bind(null, c.id, !c.enabled)} variant={c.enabled ? "secondary" : "primary"}>
                    {c.enabled ? "Enabled · disable" : "Disabled · enable"}
                  </ActionButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <ActionForm action={addCity} className="grid gap-2 border-t border-line p-5 sm:grid-cols-5" resetOnSuccess>
          <input name="nameEn" placeholder="City (English)" required className={inputCls} />
          <input name="nameAr" placeholder="المدينة" dir="rtl" required className={inputCls} />
          <input name="lat" placeholder="Lat" required inputMode="decimal" className={inputCls} />
          <input name="lng" placeholder="Lng" required inputMode="decimal" className={inputCls} />
          <SubmitButton variant="secondary">Add city</SubmitButton>
        </ActionForm>
      </Card>

      <Card className="p-5">
        <p className="mb-1 font-semibold">Car categories</p>
        <p className="mb-4 text-xs text-muted">The multiplier is applied to the fare when a passenger picks this car type.</p>
        <div className="space-y-2">
          {categories.map((c) => <CategoryRow key={c.id} c={c} />)}
        </div>
      </Card>

      <Card className="p-5">
        <p className="mb-3 font-semibold">Extra services</p>
        <div className="flex flex-wrap gap-2">
          {services.map((s) => (
            <ActionButton key={s.id} action={toggleService.bind(null, s.id, !s.enabled)} variant={s.enabled ? "secondary" : "ghost"}>
              {s.enabled ? "✓" : "✕"} {s.label}
            </ActionButton>
          ))}
        </div>
        <ActionForm action={addService} className="mt-4 flex gap-2" resetOnSuccess>
          <Field label="" className="flex-1"><input name="label" placeholder="New service, e.g. Phone charger" className={inputCls} /></Field>
          <SubmitButton variant="secondary">Add</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
