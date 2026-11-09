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
            <Link
              key={it.href}
              href={it.href}
              aria-current={active ? "page" : undefined}
              className={cn("press flex min-h-[4.25rem] flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors", active ? "text-brand-700" : "text-muted")}
            >
              <span className={cn("flex h-8 w-14 items-center justify-center rounded-full transition-all duration-200", active ? "scale-100 bg-brand-100" : "scale-90")}>{Icon({ name: it.icon }) ?? it.icon}</span>
              <span className={cn(active && "font-semibold")}>{it.label}</span>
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
