import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { NavLinks } from "@/components/NavLinks";
import { NotificationBell } from "@/components/NotificationBell";
import { Avatar } from "@/components/ui";
import { logout } from "@/lib/actions/auth";

export type NavItem = { href: string; label: string; icon: string };

/** Header + bottom tab bar (mobile) for passenger and driver apps. */
export function AppShell({ home, nav, user, badge, dark = false, children }: { home: string; nav: NavItem[]; user: { name: string; photo: string | null }; badge?: ReactNode; dark?: boolean; children: ReactNode }) {
  return (
    <div className={`flex min-h-dvh flex-col pb-20 sm:pb-0 ${dark ? "theme-dark" : ""}`}>
      <header className="sticky top-0 z-30 border-b border-line/70 bg-cream/90 backdrop-blur" style={{ top: "env(safe-area-inset-top, 0px)" }}>
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center gap-4 px-4">
          <Link href={home} aria-label="Home">
            <Logo light={dark} />
          </Link>
          {badge}
          <nav className="ml-4 hidden gap-1 sm:flex">
            <NavLinks items={nav} variant="top" />
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell />
            <details className="relative">
              <summary className="flex cursor-pointer list-none items-center rounded-full p-1 hover:bg-brand-50">
                <Avatar name={user.name} src={user.photo} size={34} />
              </summary>
              <div className="absolute right-0 mt-2 w-48 rounded-xl bg-white p-1.5 shadow-xl ring-1 ring-line">
                <p className="truncate px-3 py-2 text-sm font-medium">{user.name}</p>
                <Link href="/support" className="block rounded-lg px-3 py-2 text-sm hover:bg-cream">Help & support</Link>
                <form action={logout}>
                  <button className="w-full rounded-lg px-3 py-2 text-left text-sm text-rose-600 hover:bg-rose-50">Log out</button>
                </form>
              </div>
            </details>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 backdrop-blur sm:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
        <div className="mx-auto grid max-w-md" style={{ gridTemplateColumns: `repeat(${nav.length}, 1fr)` }}>
          <NavLinks items={nav} variant="bottom" />
        </div>
      </nav>
    </div>
  );
}
