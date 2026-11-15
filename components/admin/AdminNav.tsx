"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

type Counts = { waiting: number; hourlyWaiting: number; riyadhWaiting: number; intercityWaiting: number; pendingDrivers: number; pendingPlaces: number; openReports: number; liveRides: number; online: number };

export function AdminNav({ counts, isSuper }: { counts: Counts; isSuper: boolean }) {
  const path = usePathname();
  const items: { href: string; label: string; icon: string; badge?: number; tone?: string }[] = [
    { href: "/admin", label: "Dashboard", icon: "▦" },
    { href: "/admin/bookings", label: "Bookings · assign", icon: "📋", badge: counts.waiting, tone: "bg-amber-400 text-amber-950" },
    { href: "/admin/riyadh", label: "Inside Riyadh trips", icon: "◎", badge: counts.riyadhWaiting, tone: "bg-amber-400 text-amber-950" },
    { href: "/admin/intercity", label: "City to city trips", icon: "⇄", badge: counts.intercityWaiting, tone: "bg-amber-400 text-amber-950" },
    { href: "/admin/hourly", label: "Hourly bookings", icon: "⏱", badge: counts.hourlyWaiting, tone: "bg-amber-400 text-amber-950" },
    { href: "/admin/verification", label: "Chauffeur verification", icon: "✓", badge: counts.pendingDrivers, tone: "bg-amber-400 text-amber-950" },
    { href: "/admin/active-drivers", label: "Active chauffeurs", icon: "●", badge: counts.online, tone: "bg-emerald-400 text-emerald-950" },
    { href: "/admin/rides", label: "All rides", icon: "🚗", badge: counts.liveRides, tone: "bg-sky-300 text-sky-950" },
    { href: "/admin/users", label: "Users", icon: "👥" },
    { href: "/admin/places", label: "Places", icon: "📍", badge: counts.pendingPlaces, tone: "bg-amber-400 text-amber-950" },
    { href: "/admin/fares", label: "Fares & traffic", icon: "﷼" },
    { href: "/admin/dispatch", label: "Booking rules", icon: "⇶" },
    { href: "/admin/catalog", label: "Cities & catalogue", icon: "☰" },
    { href: "/admin/reports", label: "Reports", icon: "⚑", badge: counts.openReports, tone: "bg-rose-400 text-rose-950" },
    { href: "/admin/broadcast", label: "Broadcast", icon: "📣" },
    { href: "/admin/audit", label: "Audit log", icon: "🗒" },
    ...(isSuper ? [{ href: "/admin/admins", label: "Admin accounts", icon: "🛡" }] : []),
  ];
  return (
    <nav className="space-y-0.5">
      {items.map((it) => {
        const active = it.href === "/admin" ? path === "/admin" : path.startsWith(it.href);
        return (
          <Link key={it.href} href={it.href} className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition", active ? "bg-white/15 text-white" : "text-white/70 hover:bg-white/10 hover:text-white")}>
            <span className="w-5 text-center text-xs">{it.icon}</span>
            <span className="flex-1">{it.label}</span>
            {!!it.badge && <span className={cn("rounded-full px-1.5 text-[11px] font-bold", it.tone)}>{it.badge}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
