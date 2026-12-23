"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/icons";

type Counts = { waiting: number; hourlyWaiting: number; riyadhWaiting: number; intercityWaiting: number; pendingDrivers: number; pendingPlaces: number; openReports: number; liveRides: number; online: number };

export function AdminNav({ counts, isSuper }: { counts: Counts; isSuper: boolean }) {
  const path = usePathname();
  const items: { href: string; label: string; icon: string; badge?: number; tone?: string }[] = [
    { href: "/admin", label: "Dashboard", icon: "grid" },
    { href: "/admin/bookings", label: "Bookings · assign", icon: "clipboard", badge: counts.waiting, tone: "bg-amber-400 text-amber-950" },
    { href: "/admin/riyadh", label: "Inside Riyadh trips", icon: "building", badge: counts.riyadhWaiting, tone: "bg-amber-400 text-amber-950" },
    { href: "/admin/intercity", label: "City to city trips", icon: "route", badge: counts.intercityWaiting, tone: "bg-amber-400 text-amber-950" },
    { href: "/admin/hourly", label: "Hourly bookings", icon: "clock", badge: counts.hourlyWaiting, tone: "bg-amber-400 text-amber-950" },
    { href: "/admin/verification", label: "Chauffeur verification", icon: "shieldCheck", badge: counts.pendingDrivers, tone: "bg-amber-400 text-amber-950" },
    { href: "/admin/active-drivers", label: "Active chauffeurs", icon: "activity", badge: counts.online, tone: "bg-emerald-400 text-emerald-950" },
    { href: "/admin/live-map", label: "Live map", icon: "pin" },
    { href: "/admin/rides", label: "All rides", icon: "car", badge: counts.liveRides, tone: "bg-sky-300 text-sky-950" },
    { href: "/admin/users", label: "Users", icon: "users" },
    { href: "/admin/places", label: "Places", icon: "pin", badge: counts.pendingPlaces, tone: "bg-amber-400 text-amber-950" },
    { href: "/admin/fares", label: "Fares & traffic", icon: "coins" },
    { href: "/admin/dispatch", label: "Booking rules", icon: "sliders" },
    { href: "/admin/catalog", label: "Cities & catalogue", icon: "list" },
    { href: "/admin/reports", label: "Reports", icon: "flag", badge: counts.openReports, tone: "bg-rose-400 text-rose-950" },
    { href: "/admin/broadcast", label: "Broadcast", icon: "megaphone" },
    { href: "/admin/audit", label: "Audit log", icon: "history" },
    ...(isSuper ? [{ href: "/admin/admins", label: "Admin accounts", icon: "shield" }, { href: "/dev", label: "Dev panel", icon: "settings" }] : []),
  ];
  return (
    <nav className="space-y-0.5">
      {items.map((it) => {
        const active = it.href === "/admin" ? path === "/admin" : path.startsWith(it.href);
        return (
          <Link key={it.href} href={it.href} className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition", active ? "bg-white/15 text-white" : "text-white/70 hover:bg-white/10 hover:text-white")}>
            <Icon name={it.icon} size={18} className="shrink-0" />
            <span className="flex-1">{it.label}</span>
            {!!it.badge && <span className={cn("rounded-full px-1.5 text-[11px] font-bold", it.tone)}>{it.badge}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
