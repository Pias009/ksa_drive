import { BarChart } from "@/components/charts";
import { Card, PageTitle } from "@/components/ui";
import { requireDriver } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDateTime, nowMs, sar } from "@/lib/utils";

export const metadata = { title: "Earnings" };

const dayKey = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);

export default async function DriverEarnings() {
  const user = await requireDriver();
  const now = nowMs();
  const since = new Date(now - 30 * 24 * 3600_000);
  const rides = await db.ride.findMany({
    where: { driverId: user.id, status: "COMPLETED", completedAt: { gte: since } },
    include: { stops: { include: { place: true }, orderBy: { order: "asc" } } },
    orderBy: { completedAt: "desc" },
  });
  const net = (r: (typeof rides)[number]) => (r.finalFare ?? 0) - r.vat - r.commission;
  const sum = (days: number) => rides.filter((r) => r.completedAt && now - r.completedAt.getTime() < days * 86400_000).reduce((a, r) => a + net(r), 0);

  const byDay = new Map<string, number>();
  for (let i = 13; i >= 0; i--) byDay.set(dayKey(new Date(now - i * 86400_000)), 0);
  for (const r of rides) {
    const k = dayKey(r.completedAt!);
    if (byDay.has(k)) byDay.set(k, (byDay.get(k) ?? 0) + net(r));
  }

  return (
    <div className="space-y-5">
      <PageTitle title="Earnings" sub="Cash rides. Platform commission and VAT are shown per ride." />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Today", sum(1)],
          ["Last 7 days", sum(7)],
          ["Last 30 days", sum(30)],
          ["All time", user.driver?.earningsTotal ?? 0],
        ].map(([l, v]) => (
          <Card key={l as string} className="px-4 py-3">
            <p className="text-xs text-muted">{l}</p>
            <p className="mt-0.5 text-xl font-semibold">{sar(Math.round(v as number))}</p>
          </Card>
        ))}
      </div>
      <Card className="p-4">
        <p className="mb-3 text-sm font-semibold">Last 14 days (net SAR)</p>
        <BarChart data={[...byDay.entries()].map(([k, v]) => ({ label: k.slice(8), value: Math.round(v) }))} />
      </Card>
      <Card className="overflow-x-auto">
        <table className="w-full sm:min-w-[560px] text-sm stack-sm">
          <thead className="bg-cream text-left text-xs text-muted">
            <tr><th className="px-4 py-2.5">Completed</th><th className="px-4">Route</th><th className="px-4 text-right">Fare</th><th className="px-4 text-right">Commission + VAT</th><th className="px-4 text-right">You earned</th></tr>
          </thead>
          <tbody>
            {rides.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-muted">No completed rides in the last 30 days.</td></tr>}
            {rides.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td data-label="" className="px-4 py-2.5 text-muted">{fmtDateTime(r.completedAt)}</td>
                <td data-label="Route" className="px-4">{r.stops[0]?.place.nameEn} → {r.stops[r.stops.length - 1]?.place.nameEn}</td>
                <td data-label="Fare" className="px-4 text-right">{sar(r.finalFare)}</td>
                <td data-label="Commission + VAT" className="px-4 text-right text-muted">{sar(Math.round((r.commission + r.vat) * 100) / 100)}</td>
                <td data-label="You earned" className="px-4 text-right font-semibold">{sar(Math.round(net(r) * 100) / 100)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
