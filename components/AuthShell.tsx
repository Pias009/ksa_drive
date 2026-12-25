import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/icons";
import { Logo } from "@/components/Logo";

/**
 * The join / log-in frame: logo bar on top, one card in the middle of the screen, and a road with a car driving along
 * the bottom. Each page is for one account type (customer or chauffeur), with no switch between them.
 * Header, card and road are in normal flow, so on a short screen the page scrolls and nothing overlaps.
 */
export function AuthShell({
  title,
  sub,
  children,
  footer,
  step,
}: {
  title: string;
  sub?: ReactNode;
  children: ReactNode;
  /** Secondary action ("New here? Create an account"), shown in a strip at the bottom of the card. */
  footer?: ReactNode;
  step?: ReactNode;
}) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-cream">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <span className="auth-blob -left-24 -top-24 size-80 bg-brand-200" />
        <span className="auth-blob -right-20 top-1/3 size-72 bg-sand [animation-delay:-6s]" />
      </div>
      <header className="flex h-16 w-full shrink-0 items-center justify-between px-5 sm:px-8">
        <Link href="/welcome" aria-label="goti home">
          <Logo />
        </Link>
        {step}
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-6">
        <div className="animate-fade-up w-full max-w-[26rem] overflow-hidden rounded-3xl bg-white shadow-xl shadow-brand-900/8 ring-1 ring-line">
          <div className="p-6 sm:p-8">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
            {sub && <p className="mt-1.5 text-sm leading-relaxed text-muted">{sub}</p>}
            <div className="mt-6">{children}</div>
          </div>
          {footer && <div className="border-t border-line bg-cream/60 px-6 py-2 text-center text-sm text-muted">{footer}</div>}
        </div>
      </main>
      <Road />
    </div>
  );
}

/** A road along the bottom with a car always passing through. */
function Road() {
  return (
    <div aria-hidden className="pointer-events-none relative h-14 shrink-0 overflow-hidden bg-brand-800">
      <svg className="absolute inset-x-0 top-1/2 h-1 w-full -translate-y-1/2" preserveAspectRatio="none" viewBox="0 0 100 2">
        <line x1="0" y1="1" x2="100" y2="1" className="auth-dash" stroke="var(--color-sand)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="auth-car absolute left-0 top-2.5 flex h-9 w-16 items-center justify-center rounded-xl bg-sand text-brand-800 shadow-lg">
        <Icon name="car" size={24} strokeWidth={2} />
      </div>
    </div>
  );
}
