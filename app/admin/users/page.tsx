import Link from "next/link";
import { Avatar, Card, inputCls, PageTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { cn, fmtDate } from "@/lib/utils";

export const metadata = { title: "Users" };

export default async function AdminUsers({ searchParams }: PageProps<"/admin/users">) {
  await requireAdmin();
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const role = s("role");
  const status = s("status");
  const cityId = s("city");
  const q = s("q").trim();

  const where: Prisma.UserWhereInput = {
    role: role ? (role as "PASSENGER") : { in: ["PASSENGER", "DRIVER"] },
    ...(status ? { status: status as "ACTIVE" } : {}),
    ...(cityId ? { cityId } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { phone: { contains: q, mode: "insensitive" } }, { driver: { plateNumber: { contains: q.toUpperCase(), mode: "insensitive" } } }] } : {}),
  };
  const [cities, users, total] = await Promise.all([
    db.city.findMany({ orderBy: { nameEn: "asc" } }),
    db.user.findMany({
      where,
      include: { city: true, driver: { select: { verification: true, availability: true, plateNumber: true } }, _count: { select: { ridesAsPassenger: true, ridesAsDriver: true, reportsAgainst: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.user.count({ where }),
  ]);

  return (
    <div>
      <PageTitle title="Users" sub={`${total} passengers and chauffeurs`} />
      <form className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <input name="q" defaultValue={q} placeholder="Name, email, phone or plate" className={`${inputCls} lg:col-span-2`} />
        <select name="role" defaultValue={role} className={inputCls}>
          <option value="">Passengers & chauffeurs</option>
          <option value="PASSENGER">Passengers</option>
          <option value="DRIVER">Chauffeurs</option>
        </select>
        <select name="status" defaultValue={status} className={inputCls}>
          <option value="">Any status</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
          <option value="BANNED">Banned</option>
        </select>
        <div className="flex gap-2">
          <select name="city" defaultValue={cityId} className={inputCls}>
            <option value="">All cities</option>
            {cities.map((c) => <option key={c.id} value={c.id}>{c.nameEn}</option>)}
          </select>
          <button className="rounded-xl bg-brand-600 px-4 text-sm font-medium text-white">Go</button>
        </div>
      </form>
      <Card className="overflow-x-auto">
        <table className="w-full sm:min-w-[820px] text-sm stack-sm">
          <thead className="bg-cream text-left text-xs text-muted">
            <tr><th className="px-4 py-2.5">User</th><th className="px-4">Role</th><th className="px-4">City</th><th className="px-4">Trips</th><th className="px-4">Rating</th><th className="px-4">Reports</th><th className="px-4">Status</th><th className="px-4">Joined</th></tr>
          </thead>
          <tbody>
            {users.length === 0 && <tr><td colSpan={8} className="px-4 py-10 text-center text-muted">No users match.</td></tr>}
            {users.map((u) => (
              <tr key={u.id} className="border-t border-line hover:bg-cream/60">
                <td data-label="" className="px-4 py-2.5">
                  <Link href={`/admin/users/${u.id}`} className="flex items-center gap-2 hover:underline">
                    <Avatar name={u.name} src={u.photo} size={30} />
                    <span><span className="block font-medium">{u.name}</span><span className="text-xs text-muted">{[u.email, u.phone ?? "no phone"].filter(Boolean).join(" · ")}</span></span>
                  </Link>
                </td>
                <td data-label="Role" className="px-4 text-xs">
                  {u.role === "DRIVER" ? "Chauffeur" : "Passenger"}
                  {u.driver && <span className="block text-muted">{u.driver.verification.toLowerCase()} · {u.driver.plateNumber}</span>}
                </td>
                <td data-label="City" className="px-4">{u.city?.nameEn ?? "—"}</td>
                <td data-label="Trips" className="px-4">{u.role === "DRIVER" ? u._count.ridesAsDriver : u._count.ridesAsPassenger}</td>
                <td data-label="Rating" className={cn("px-4", u.ratingCount && u.avgRating < 3.5 && "font-semibold text-rose-600")}>{u.ratingCount ? `★ ${u.avgRating.toFixed(1)} (${u.ratingCount})` : "—"}</td>
                <td data-label="Reports" className={cn("px-4", u._count.reportsAgainst > 0 && "font-semibold text-rose-600")}>{u._count.reportsAgainst}</td>
                <td data-label="Status" className="px-4"><span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", u.status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800")}>{u.status.toLowerCase()}</span></td>
                <td data-label="Joined" className="px-4 text-xs text-muted">{fmtDate(u.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
