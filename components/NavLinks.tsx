"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";
import { cn } from "@/lib/utils";

type Item = { href: string; label: string; icon: string };

export function NavLinks({ items, variant }: { items: Item[]; variant: "top" | "bottom" | "side" }) {
  const path = usePathname();
  const isActive = (href: string) => {
    const roots = ["/ride", "/driver", "/admin"];
    return roots.includes(href) ? path === href || (path.startsWith(href + "/") && !items.some((i) => i.href !== href && path.startsWith(i.href))) : path.startsWith(href);
  };
  return (
    <>
      {items.map((it) => {
        const active = isActive(it.href);
        if (variant === "bottom") {
          return (
            <Link key={it.href} href={it.href} className={cn("flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium", active ? "text-brand-700" : "text-muted")}>
              <span className={cn("flex h-7 w-12 items-center justify-center rounded-full text-base", active && "bg-brand-100")}>{Icon({ name: it.icon }) ?? it.icon}</span>
              {it.label}
            </Link>
          );
        }
        if (variant === "side") {
          return (
            <Link key={it.href} href={it.href} className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition", active ? "bg-white/15 text-white" : "text-white/70 hover:bg-white/10 hover:text-white")}>
              <span className="w-5 text-center">{Icon({ name: it.icon, size: 18 }) ?? it.icon}</span>
              {it.label}
            </Link>
          );
        }
        return (
          <Link key={it.href} href={it.href} className={cn("rounded-lg px-3 py-2 text-sm font-medium", active ? "bg-brand-100 text-brand-800" : "text-muted hover:bg-white hover:text-ink")}>
            {it.label}
          </Link>
        );
      })}
    </>
  );
}
