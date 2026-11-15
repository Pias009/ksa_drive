import Link from "next/link";
import { Logo } from "@/components/Logo";
import { NotificationBell } from "@/components/NotificationBell";
import { logout } from "@/lib/actions/auth";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { AdminNav } from "@/components/admin/AdminNav";
import { sweepStale } from "@/lib/dispatch";
import { INTERCITY_WHERE, RIYADH_WHERE } from "@/components/admin/TripBookings";
import { Icon } from "@/components/icons";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const me = await requireAdmin();
  await sweepStale();
  const [waiting, hourlyWaiting, riyadhWaiting, intercityWaiting, pendingDrivers, pendingPlaces, openReports, liveRides, online] = await Promise.all([
    db.ride.count({ where: { status: "OPEN" } }),
    db.ride.count({ where: { status: "OPEN", tripType: "HOURLY" } }),
    db.ride.count({ where: { ...RIYADH_WHERE, status: "OPEN" } }),
    db.ride.count({ where: { ...INTERCITY_WHERE, status: "OPEN" } }),
    db.driverProfile.count({ where: { verification: "PENDING" } }),
    db.place.count({ where: { status: "PENDING" } }),
    db.report.count({ where: { status: "OPEN" } }),
    db.ride.count({ where: { status: { in: ["ASSIGNED", "ACCEPTED", "DRIVER_ARRIVED", "STARTED"] } } }),
    db.driverProfile.count({ where: { availability: { in: ["ONLINE", "ON_TRIP"] } } }),
  ]);
  const counts = { waiting, hourlyWaiting, riyadhWaiting, intercityWaiting, pendingDrivers, pendingPlaces, openReports, liveRides, online };
  const isSuper = me.role === "SUPER_ADMIN";

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-brand-800 px-3 py-5 lg:flex">
        <Link href="/admin" className="mb-6 px-2"><Logo light /></Link>
        <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-white/40">Admin panel</p>
        <div className="flex-1 overflow-y-auto"><AdminNav counts={counts} isSuper={isSuper} /></div>
        <div className="mt-4 border-t border-white/10 pt-4 px-3 text-sm text-white/70">
          <p className="truncate font-medium text-white">{me.name}</p>
          <p className="truncate text-xs">{me.role === "SUPER_ADMIN" ? "Super admin" : "Admin"}</p>
          <form action={logout}><button className="mt-2 text-xs text-white/60 hover:text-white">Log out</button></form>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-cream/90 px-4 backdrop-blur">
          <details className="relative lg:hidden">
            <summary className="flex size-10 cursor-pointer list-none items-center justify-center rounded-lg text-xl text-brand-700 hover:bg-brand-50" aria-label="Menu"><Icon name="menu" size={22} /></summary>
            <div className="absolute left-0 mt-2 max-h-[80dvh] w-64 overflow-y-auto rounded-2xl bg-brand-800 p-3 shadow-2xl">
              <AdminNav counts={counts} isSuper={isSuper} />
              <form action={logout} className="mt-2 border-t border-white/10 pt-2"><button className="px-3 py-1 text-sm text-white/70">Log out</button></form>
            </div>
          </details>
          <span className="lg:hidden"><Logo /></span>
          <div className="ml-auto flex items-center gap-3 text-xs text-muted">
            <span className="hidden items-center gap-1.5 sm:flex"><span className="size-2 rounded-full bg-emerald-500" />{online} chauffeurs active</span>
            {waiting > 0 && <Link href="/admin/bookings" className="rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-900">{waiting} to assign</Link>}
            <span className="hidden sm:inline">· {liveRides} assigned/live</span>
            <NotificationBell userId={me.id} scope="admin" />
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
