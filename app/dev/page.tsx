import Link from "next/link";
import { AlertForm } from "@/components/dev/AlertForm";
import { DelayForm } from "@/components/dev/DelayForm";
import { GpsPanel } from "@/components/dev/GpsPanel";
import { Logo } from "@/components/Logo";
import { Card } from "@/components/ui";
import { logout } from "@/lib/actions/auth";
import { requireSuperAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { gpsReport } from "@/lib/dev-gps";
import { getTimings } from "@/lib/timings-store";
import { fmtDateTime } from "@/lib/utils";

export const metadata = { title: "Dev panel", robots: { index: false } };

export default async function DevPanel() {
  await requireSuperAdmin();
  const [gps, timings, log] = await Promise.all([
    gpsReport(),
    getTimings(),
    db.auditLog.findMany({ where: { action: { in: ["DEV_ALERT", "DEV_TIMINGS"] } }, include: { admin: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 8 }),
  ]);
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <Logo />
          <h1 className="font-semibold">Dev panel</h1>
          <nav className="ml-auto flex items-center gap-4 text-sm">
            <Link href="/admin" className="font-medium text-brand-700 hover:underline">Admin panel</Link>
            <form action={logout}><button className="text-muted hover:text-ink">Log out</button></form>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6">
        <GpsPanel initial={gps} />
        <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
          <section>
            <h2 className="mb-3 text-lg font-semibold">Delays</h2>
            <DelayForm t={timings} />
          </section>
          <div className="space-y-6">
            <section>
              <h2 className="mb-3 text-lg font-semibold">Alert the admin panel</h2>
              <AlertForm />
            </section>
            <section>
              <h2 className="mb-3 text-lg font-semibold">Recent changes and alerts</h2>
              <Card className="divide-y divide-line">
                {log.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted">Nothing yet.</p>}
                {log.map((l) => (
                  <div key={l.id} className="px-4 py-3 text-sm">
                    <p>{l.details}</p>
                    <p className="text-xs text-muted">{l.action === "DEV_ALERT" ? "Alert" : "Delays"} · {l.admin.name} · {fmtDateTime(l.createdAt)}</p>
                  </div>
                ))}
              </Card>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
