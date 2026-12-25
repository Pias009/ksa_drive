import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";

export function StaticPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="app-hide mx-auto flex max-w-3xl items-center justify-between px-5 pt-5">
        <Link href="/"><Logo /></Link>
        <Link href="/login" className="text-sm font-medium text-brand-700">Log in</Link>
      </header>
      <main className="mx-auto max-w-3xl px-5 pb-10 pt-7">
        <h1 className="mb-4 text-2xl sm:text-3xl font-semibold tracking-tight">{title}</h1>
        <div className="space-y-4 text-[15px] leading-relaxed text-ink/85 [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-ink">{children}</div>
      </main>
    </div>
  );
}
