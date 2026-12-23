import Link from "next/link";
import type { ReactNode } from "react";
import { SoundToggle } from "@/components/feedback/SoundToggle";
import { Logo } from "@/components/Logo";
import { NavLinks } from "@/components/NavLinks";
import { NotificationBell } from "@/components/NotificationBell";
import { Avatar } from "@/components/ui";
import { logout } from "@/lib/actions/auth";

export type NavItem = { href: string; label: string; icon: string };

/** Header + bottom tab bar (mobile) for passenger and driver apps. */
export function AppShell({ home, nav, user, badge, dark = false, children }: { home: string; nav: NavItem[]; user: { id: string; name: string; photo: string | null }; badge?: ReactNode; dark?: boolean; children: ReactNode }) {
  return (
    <div className={`app-shell flex min-h-dvh flex-col pb-[calc(4.25rem+env(safe-area-inset-bottom))] sm:pb-0 ${dark ? "theme-dark" : ""}`}>
      <header className="app-hide sticky top-0 z-30 border-b border-line/70 bg-cream/90 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:h-16 sm:gap-4 sm:px-4">
          <Link href={home} aria-label="Home" className="shrink-0">
            <Logo light={dark} />
          </Link>
          {badge}
          <nav className="ml-4 hidden gap-1 sm:flex">
            <NavLinks items={nav} variant="top" />
          </nav>
          <div className="ml-auto flex items-center">
            <SoundToggle />
            <NotificationBell userId={user.id} scope="app" />
            <details className="group relative">
              <summary className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full hover:bg-brand-50 [&::-webkit-details-marker]:hidden" aria-label="Account menu">
                <Avatar name={user.name} src={user.photo} size={32} />
              </summary>
              <div className="absolute right-0 z-40 mt-2 w-56 rounded-2xl bg-white p-1.5 shadow-2xl ring-1 ring-line">
                <p className="truncate px-3 py-2.5 text-sm font-semibold">{user.name}</p>
                <Link href="/support" className="flex min-h-11 items-center rounded-xl px-3 text-sm hover:bg-cream">Help & support</Link>
                <form action={logout}>
                  <button className="flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm text-rose-600 hover:bg-rose-50">Log out</button>
                </form>
              </div>
            </details>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:py-6">{children}</main>
      <nav
        aria-label="Main"
        className="app-hide fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl sm:hidden"
      >
        <div className="mx-auto grid max-w-md" style={{ gridTemplateColumns: `repeat(${nav.length}, 1fr)` }}>
          <NavLinks items={nav} variant="bottom" />
        </div>
      </nav>
    </div>
  );
}
