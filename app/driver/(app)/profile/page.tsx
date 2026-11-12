import Link from "next/link";
import pkg from "@/package.json";
import { Icon } from "@/components/icons";
import { Avatar } from "@/components/ui";
import { logout } from "@/lib/actions/auth";
import { requireDriver } from "@/lib/auth";
import { BRAND } from "@/lib/constants";
import { db } from "@/lib/db";
import { nowMs } from "@/lib/utils";

export const metadata = { title: "You" };

/** Driver "You" tab: rating stats on top, then everything else as a simple list. */
export default async function DriverYou() {
  const user = await requireDriver();
  const p = user.driver;
  const since = new Date(nowMs() - 90 * 86400_000);
  const [recent, latest, trips] = await Promise.all([
    db.rating.aggregate({ where: { toUserId: user.id, createdAt: { gte: since } }, _avg: { stars: true }, _count: true }),
    db.rating.findMany({ where: { toUserId: user.id }, orderBy: { createdAt: "desc" }, select: { stars: true }, take: 500 }),
    db.ride.count({ where: { driverId: user.id, status: "COMPLETED" } }),
  ]);
  const firstMiss = latest.findIndex((r) => r.stars < 5);
  const streak = firstMiss === -1 ? latest.length : firstMiss;
  const car = [p?.carColor, p?.carMake, p?.carModel].filter(Boolean).join(" ");

  const menu = [
    { href: "/driver/profile/edit", icon: "user", label: "Profile & car" },
    { href: "/driver/profile/edit#documents", icon: "clipboard", label: "Your documents" },
    { href: "/driver/routes", icon: "route", label: "Your routes" },
    { href: "/driver/earnings", icon: "wallet", label: "Earnings" },
    { href: "/support", icon: "help", label: "Help center" },
    { href: `tel:${BRAND.supportPhone.replace(/\s/g, "")}`, icon: "phone", label: `Call ${BRAND.name} support` },
    { href: "/terms", icon: "shield", label: "Legal" },
  ];

  return (
    <div className="mx-auto max-w-lg space-y-5">
      <div className="flex items-center gap-4">
        <Avatar name={user.name} src={user.photo} size={60} />
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{user.name}</h1>
          <p className="truncate text-sm text-black/55">
            {car || "Add your car"}
            {p?.plateNumber ? ` · ${p.plateNumber}` : ""}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Stat icon="star" label="90-day rating" value={recent._count ? (recent._avg.stars ?? 0).toFixed(1) : "–"} hint={recent._count ? `${recent._count} rating${recent._count > 1 ? "s" : ""}` : "No ratings yet"} />
        <Stat icon="flame" label="5-star streak" value={String(streak)} hint={`${trips} trip${trips === 1 ? "" : "s"} done`} />
      </div>

      <nav aria-label="Account" className="overflow-hidden rounded-3xl bg-white ring-1 ring-black/10">
        <ul className="divide-y divide-black/5">
          {menu.map((m) => (
            <li key={m.href}>
              <Link href={m.href} className="flex min-h-14 items-center gap-4 px-4 text-[15px] font-medium transition hover:bg-stone-50 active:bg-stone-100">
                <Icon name={m.icon} size={20} className="text-black/70" />
                <span className="flex-1">{m.label}</span>
                <Icon name="chevronRight" size={18} className="text-black/40" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <form action={logout} className="overflow-hidden rounded-3xl bg-white ring-1 ring-black/10">
        <button className="flex min-h-14 w-full items-center gap-4 px-4 text-left text-[15px] font-medium text-rose-600 transition hover:bg-rose-50">
          <Icon name="logout" size={20} />
          <span className="flex-1">Log out</span>
          <Icon name="chevronRight" size={18} className="text-rose-300" />
        </button>
      </form>

      <p className="pb-2 text-center text-sm text-black/45">App version {pkg.version}</p>
    </div>
  );
}

function Stat({ icon, label, value, hint }: { icon: string; label: string; value: string; hint: string }) {
  return (
    <div className="rounded-3xl bg-white p-4 ring-1 ring-black/10">
      <Icon name={icon} size={22} className="text-black/70" />
      <p className="mt-4 text-sm text-black/55">{label}</p>
      <p className="text-3xl font-semibold tabular-nums">{value}</p>
      <p className="mt-0.5 text-xs text-black/45">{hint}</p>
    </div>
  );
}
