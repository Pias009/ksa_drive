import { Card } from "@/components/ui";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/utils";

/** Average stars, star breakdown and recent reviews for a user (shown on driver profiles). */
export async function RatingSummary({ userId, title = "Rating from passengers", showPriorityNote = false }: { userId: string; title?: string; showPriorityNote?: boolean }) {
  const [user, groups, recent] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { avgRating: true, ratingCount: true } }),
    db.rating.groupBy({ by: ["stars"], where: { toUserId: userId }, _count: true }),
    db.rating.findMany({ where: { toUserId: userId }, include: { fromUser: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 6 }),
  ]);
  const count = user?.ratingCount ?? 0;
  const avg = user?.avgRating ?? 0;
  const max = Math.max(1, ...groups.map((g) => g._count));

  return (
    <Card className="p-5">
      <p className="mb-4 font-semibold">{title}</p>
      <div className="flex flex-wrap items-center gap-6">
        <div className="text-center">
          <p className="text-4xl font-semibold text-ink">{count ? avg.toFixed(1) : "–"}</p>
          <p className="text-lg tracking-wider text-amber-400" aria-label={`${avg.toFixed(1)} out of 5`}>
            {[1, 2, 3, 4, 5].map((i) => (
              <span key={i} className={i <= Math.round(avg) ? "" : "text-line"}>★</span>
            ))}
          </p>
          <p className="text-xs text-muted">{count} rating{count === 1 ? "" : "s"}</p>
        </div>
        <ul className="min-w-48 flex-1 space-y-1">
          {[5, 4, 3, 2, 1].map((n) => {
            const c = groups.find((g) => g.stars === n)?._count ?? 0;
            return (
              <li key={n} className="flex items-center gap-2 text-xs">
                <span className="w-6 text-muted">{n}★</span>
                <span className="h-2 flex-1 rounded-full bg-cream">
                  <span className="block h-full rounded-full bg-amber-400" style={{ width: `${(c / max) * 100}%` }} />
                </span>
                <span className="w-6 text-right tabular-nums text-muted">{c}</span>
              </li>
            );
          })}
        </ul>
      </div>
      {showPriorityNote && <p className="mt-4 rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-800">Best-rated active chauffeurs get priority when the team assigns new bookings.</p>}
      {recent.length > 0 && (
        <ul className="mt-4 space-y-2 border-t border-line pt-4">
          {recent.map((r) => (
            <li key={r.id} className="text-sm">
              <span className="text-amber-500">{"★".repeat(r.stars)}</span>
              <span className="text-line">{"★".repeat(5 - r.stars)}</span>
              <span className="ml-2 text-xs text-muted">{r.fromUser.name.split(" ")[0]} · {fmtDate(r.createdAt)}</span>
              {r.comment && <p className="text-muted">“{r.comment}”</p>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
