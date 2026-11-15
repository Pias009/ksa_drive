import Link from "next/link";
import { PlaceEditor, PlaceRowActions } from "@/components/admin/PlaceAdmin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, inputCls, PageTitle } from "@/components/ui";
import { importPlaces } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { PLACE_KINDS } from "@/lib/constants";
import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { cn, fmtDate } from "@/lib/utils";

export const metadata = { title: "Places" };

export default async function AdminPlaces({ searchParams }: PageProps<"/admin/places">) {
  await requireAdmin();
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const q = s("q").trim();
  const cityId = s("city");
  const status = s("status");
  const kind = s("kind");
  const page = Math.max(1, Number(s("page")) || 1);
  const take = 50;
  const where: Prisma.PlaceWhereInput = {
    ...(q ? { OR: [{ nameEn: { contains: q, mode: "insensitive" } }, { nameAr: { contains: q, mode: "insensitive" } }] } : {}),
    ...(cityId ? { cityId } : {}),
    ...(status ? { status: status as "PENDING" } : {}),
    ...(kind ? { kind } : {}),
  };
  const [cities, places, total, pendingCount] = await Promise.all([
    db.city.findMany({ orderBy: { nameEn: "asc" } }),
    db.place.findMany({ where, include: { city: true, createdBy: { select: { name: true, role: true } } }, orderBy: [{ status: "desc" }, { usageCount: "desc" }], skip: (page - 1) * take, take }),
    db.place.count({ where }),
    db.place.count({ where: { status: "PENDING" } }),
  ]);
  const cityOpts = cities.map((c) => ({ id: c.id, nameEn: c.nameEn }));
  const qs = (p: number) => `?${new URLSearchParams({ q, city: cityId, status, kind, page: String(p) })}`;

  return (
    <div className="space-y-5">
      <PageTitle
        title="Places"
        sub="Every place name passengers and chauffeurs use is stored here. Approve new names, fix spelling or coordinates, and merge duplicates."
        action={<a href="/api/admin/export/places" download className="text-sm font-medium text-brand-700 hover:underline">Export CSV</a>}
      />

      <div className="flex flex-wrap gap-2">
        <Link href="?" className={cn("rounded-full px-3 py-1.5 text-sm ring-1", !status ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line")}>All</Link>
        <Link href="?status=PENDING" className={cn("rounded-full px-3 py-1.5 text-sm ring-1", status === "PENDING" ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line")}>New from users <b>{pendingCount}</b></Link>
        <Link href="?status=APPROVED" className={cn("rounded-full px-3 py-1.5 text-sm ring-1", status === "APPROVED" ? "bg-brand-600 text-white ring-brand-600" : "bg-white ring-line")}>Approved</Link>
      </div>

      <form className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <input type="hidden" name="status" value={status} />
        <input name="q" defaultValue={q} placeholder="Search English or Arabic name" className={`${inputCls} lg:col-span-2`} />
        <select name="city" defaultValue={cityId} className={inputCls}>
          <option value="">All cities</option>
          {cities.map((c) => <option key={c.id} value={c.id}>{c.nameEn}</option>)}
        </select>
        <select name="kind" defaultValue={kind} className={inputCls}>
          <option value="">All kinds</option>
          {PLACE_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <button className="h-11 rounded-xl bg-brand-600 px-4 text-sm font-medium text-white">Filter</button>
      </form>

      <Card className="overflow-x-auto">
        <table className="w-full sm:min-w-[900px] text-sm stack-sm">
          <thead className="bg-cream text-left text-xs text-muted">
            <tr><th className="px-4 py-2.5">Name</th><th className="px-4">City</th><th className="px-4">Kind</th><th className="px-4">Coordinates</th><th className="px-4 text-right">Used</th><th className="px-4">Added</th><th className="px-4">Actions</th></tr>
          </thead>
          <tbody>
            {places.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-muted">No places match.</td></tr>}
            {places.map((p) => (
              <tr key={p.id} className={cn("border-t border-line align-top", p.status === "PENDING" && "bg-amber-50/50")}>
                <td data-label="" className="px-4 py-2.5">
                  <p className="font-medium">{p.nameEn} {p.status === "PENDING" && <span className="ml-1 rounded-full bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-800">NEW</span>}</p>
                  {p.nameAr && <p className="text-xs text-muted" dir="rtl">{p.nameAr}</p>}
                </td>
                <td data-label="City" className="px-4 py-2.5">{p.city.nameEn}</td>
                <td data-label="Kind" className="px-4 py-2.5 text-xs">{p.kind}</td>
                <td data-label="Coordinates" className="px-4 py-2.5 font-mono text-xs">
                  <a href={`https://www.google.com/maps?q=${p.lat},${p.lng}`} target="_blank" rel="noreferrer" className="hover:underline">{p.lat.toFixed(4)}, {p.lng.toFixed(4)}</a>
                </td>
                <td data-label="Used" className="px-4 py-2.5 text-right tabular-nums">{p.usageCount}</td>
                <td data-label="Added" className="px-4 py-2.5 text-xs text-muted">{p.createdBy ? `${p.createdBy.name}` : "seed"}<br />{fmtDate(p.createdAt)}</td>
                <td data-label="Actions" className="px-4 py-2.5">
                  <PlaceRowActions
                    place={{ id: p.id, nameEn: p.nameEn, nameAr: p.nameAr, cityId: p.cityId, kind: p.kind, lat: p.lat, lng: p.lng, status: p.status }}
                    cities={cityOpts}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {total > take && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted">{total} places · page {page}</span>
          <div className="flex gap-2">
            {page > 1 && <Link href={qs(page - 1)} className="rounded-lg bg-white px-3 py-1.5 ring-1 ring-line">← Prev</Link>}
            {page * take < total && <Link href={qs(page + 1)} className="rounded-lg bg-white px-3 py-1.5 ring-1 ring-line">Next →</Link>}
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <p className="mb-3 font-semibold">Add a place</p>
          <PlaceEditor place={null} cities={cityOpts} />
        </Card>
        <Card className="p-5">
          <p className="mb-1 font-semibold">Import from CSV</p>
          <p className="mb-3 text-xs text-muted">Columns: <code>nameEn,nameAr,city,kind,lat,lng</code> (first row is the header). Duplicates are skipped.</p>
          <ActionForm action={importPlaces} className="space-y-3">
            <input type="file" name="file" accept=".csv,text/csv" className="block w-full text-sm" />
            <SubmitButton variant="secondary">Import</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}
