import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/icons";
import { Logo } from "@/components/Logo";
import { cn } from "@/lib/utils";

type Role = "passenger" | "driver";

/**
 * The join / log-in frame: a drifting colour field and a road with a car driving along the bottom, the logo, and one
 * card that rises in. `tabs` adds the Passenger | Driver switch above the card (the switch names the page, so the
 * heading is kept for screen readers only).
 */
export function AuthShell({
  title,
  sub,
  children,
  footer,
  step,
  tabs,
}: {
  title: string;
  sub?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  step?: ReactNode;
  tabs?: Role;
}) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden">
      <Backdrop />
      <header className="mx-auto flex w-full max-w-md items-center justify-between px-5 pt-5">
        <Link href="/welcome" aria-label="goti.site home">
          <Logo />
        </Link>
        {step}
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-5 pb-36 pt-6">
        {tabs && <RoleTabs active={tabs} />}
        <div className="animate-fade-up rounded-[28px] bg-white/80 p-5 shadow-2xl shadow-brand-900/10 ring-1 ring-white backdrop-blur-xl sm:p-7">
          <h1 className={cn("text-2xl font-semibold tracking-tight text-ink", tabs && "sr-only")}>{title}</h1>
          {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
          <div className={cn(!tabs && "mt-5")}>{children}</div>
        </div>
        {footer && <div className="mt-5 text-center text-sm text-muted">{footer}</div>}
      </main>
    </div>
  );
}

/** Passenger | Driver, a segmented switch whose pill slides in from the side you came from. */
function RoleTabs({ active }: { active: Role }) {
  const items: { role: Role; href: string; label: string; icon: "user" | "wheel" }[] = [
    { role: "passenger", href: "/join/passenger", label: "Passenger", icon: "user" },
    { role: "driver", href: "/join/driver", label: "Shofer", icon: "wheel" },
  ];
  return (
    <nav aria-label="Account type" className="animate-fade-up relative mb-4 grid grid-cols-2 rounded-2xl bg-white/70 p-1.5 shadow-sm ring-1 ring-line backdrop-blur">
      <span
        aria-hidden
        className={cn(
          "auth-tab-in absolute inset-y-1.5 w-[calc(50%-0.375rem)] rounded-xl bg-brand-600 shadow-md shadow-brand-900/20",
          active === "passenger" ? "left-1.5 [--from:100%]" : "left-1/2 [--from:-100%]",
        )}
      />
      {items.map((it) => {
        const on = it.role === active;
        return (
          <Link
            key={it.role}
            href={it.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "relative z-10 flex h-12 items-center justify-center gap-2 rounded-xl text-[15px] font-semibold transition-colors",
              on ? "text-white" : "text-muted hover:text-ink",
            )}
          >
            <Icon name={it.icon} size={19} strokeWidth={on ? 2.1 : 1.8} />
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Colour that drifts, and a road at the bottom with a car always passing through. */
function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-cream">
      <span className="auth-blob -left-24 -top-24 size-80 bg-brand-200" />
      <span className="auth-blob -right-20 top-1/3 size-72 bg-sand [animation-delay:-6s]" />
      <span className="auth-blob bottom-10 left-1/4 size-64 bg-brand-100 [animation-delay:-11s]" />
      <div className="absolute inset-x-0 bottom-0 h-24">
        <div className="absolute inset-x-0 bottom-0 h-16 bg-brand-800" />
        <svg className="absolute inset-x-0 bottom-[30px] h-1 w-full" preserveAspectRatio="none" viewBox="0 0 100 2">
          <line x1="0" y1="1" x2="100" y2="1" className="auth-dash" stroke="var(--color-sand)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="auth-car absolute bottom-[12px] left-0 flex h-9 w-16 items-center justify-center rounded-xl bg-sand text-brand-800 shadow-lg">
          <Icon name="car" size={24} strokeWidth={2} />
        </div>
      </div>
    </div>
  );
}
