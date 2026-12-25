import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/admin/ActionButton";
import { RideTable } from "@/components/RideTable";
import { Avatar, Card, PageTitle, Stars } from "@/components/ui";
import { deleteDriverAccount, resetPassword, setUserStatus } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { countryName } from "@/lib/phone";
import { cn, fmtDate, fmtDateTime, sar } from "@/lib/utils";

export const metadata = { title: "User" };

export default async function AdminUser({ params }: PageProps<"/admin/users/[id]">) {
  const me = await requireAdmin();
  const { id } = await params;
  const u = await db.user.findUnique({
    where: { id },
    include: {
      city: true,
      driver: true,
      ratingsReceived: { include: { fromUser: true }, orderBy: { createdAt: "desc" }, take: 10 },
      reportsAgainst: { include: { reporter: true }, orderBy: { createdAt: "desc" } },
      reportsMade: { orderBy: { createdAt: "desc" }, take: 5 },
    },
  });
  if (!u) notFound();
  const isDriver = u.role === "DRIVER";
  const rides = await db.ride.findMany({
    where: isDriver ? { driverId: u.id } : { passengerId: u.id },
    include: { stops: { include: { place: true }, orderBy: { order: "asc" } }, passenger: true, driver: true },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  const completed = rides.filter((r) => r.status === "COMPLETED");
  const spent = completed.reduce((a, r) => a + (r.finalFare ?? 0), 0);
  const canModerate = u.role !== "SUPER_ADMIN" && (u.role !== "ADMIN" || me.role === "SUPER_ADMIN");

  return (
    <div className="space-y-5">
      <Link href="/admin/users" className="text-sm text-muted hover:text-ink">← Users</Link>
      <PageTitle
        title={u.name}
        sub={`${isDriver ? "Chauffeur" : u.role === "PASSENGER" ? "Passenger" : "Admin"} · ${u.city?.nameEn ?? "no city"} · joined ${fmtDate(u.createdAt)}`}
        action={<span className={cn("rounded-full px-3 py-1 text-sm font-semibold", u.status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800")}>{u.status.toLowerCase()}</span>}
      />
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-3">
            <Card className="px-4 py-3"><p className="text-xs text-muted">Trips</p><p className="text-xl font-semibold">{rides.length}</p></Card>
            <Card className="px-4 py-3"><p className="text-xs text-muted">Completed</p><p className="text-xl font-semibold">{completed.length}</p></Card>
            <Card className="px-4 py-3"><p className="text-xs text-muted">{isDriver ? "Fares earned" : "Spent"}</p><p className="text-xl font-semibold">{sar(Math.round(spent))}</p></Card>
          </div>
          <div>
            <p className="mb-2 font-semibold">Recent trips</p>
            <RideTable rides={rides.map((r) => ({ ...r, other: isDriver ? r.passenger.name : r.driver?.name ?? null }))} hrefBase="/admin/rides" otherLabel={isDriver ? "Passenger" : "Chauffeur"} />
          </div>
          {u.reportsAgainst.length > 0 && (
            <Card className="p-5">
              <p className="mb-2 font-semibold text-rose-700">Reports against this user ({u.reportsAgainst.length})</p>
              <ul className="space-y-2 text-sm">
                {u.reportsAgainst.map((r) => <li key={r.id}><b>{r.category}</b> by {r.reporter.name} · {fmtDateTime(r.createdAt)}<br /><span className="text-muted">{r.text}</span></li>)}
              </ul>
            </Card>
          )}
          <Card className="p-5">
            <p className="mb-2 font-semibold">Ratings received</p>
            {u.ratingsReceived.length === 0 && <p className="text-sm text-muted">None yet.</p>}
            <ul className="space-y-1.5 text-sm">
              {u.ratingsReceived.map((r) => <li key={r.id}><span className="text-amber-500">{"★".repeat(r.stars)}</span> by {r.fromUser.name}{r.comment ? `: “${r.comment}”` : ""}</li>)}
            </ul>
          </Card>
        </div>
        <div className="space-y-4">
          <Card className="p-5">
            <div className="mb-3 flex items-center gap-3">
              <Avatar name={u.name} src={u.photo} size={56} />
              <div><p className="font-semibold">{u.name}</p><Stars value={u.avgRating} count={u.ratingCount} /></div>
            </div>
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Email</dt><dd>{u.email ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Phone</dt><dd>{u.phone ?? "—"}</dd></div>
              {u.role === "PASSENGER" && <div className="flex justify-between"><dt className="text-muted">Nationality</dt><dd>{u.nationality ? countryName(u.nationality) : "—"}</dd></div>}
              <div className="flex justify-between"><dt className="text-muted">Gender</dt><dd>{u.gender?.toLowerCase() ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Login</dt><dd>{u.googleId ? "Google" : ""}{u.googleId && u.passwordHash ? " + " : ""}{u.passwordHash ? "Password" : ""}</dd></div>
            </dl>
            {u.driver && <Link href={`/admin/verification/${u.driver.id}`} className="mt-3 block text-sm font-medium text-brand-700 underline">Chauffeur documents & car →</Link>}
          </Card>
          {canModerate && (
            <Card className="space-y-2 p-5">
              <p className="font-semibold">Account actions</p>
              <div className="flex flex-wrap gap-2">
                {u.status !== "ACTIVE" && <ActionButton action={setUserStatus.bind(null, u.id, "ACTIVE")} variant="primary">Activate</ActionButton>}
                {u.status !== "SUSPENDED" && <ActionButton action={setUserStatus.bind(null, u.id, "SUSPENDED")} confirm="Suspend?">Suspend</ActionButton>}
                {u.status !== "BANNED" && <ActionButton action={setUserStatus.bind(null, u.id, "BANNED")} variant="danger" confirm="Ban permanently?">Ban</ActionButton>}
              </div>
              <ActionButton action={resetPassword.bind(null, u.id)} variant="ghost" confirm="Generate a temporary password?">Reset password</ActionButton>
            </Card>
          )}
          {isDriver && (
            <Card className="space-y-2 border-rose-200 p-5">
              <p className="font-semibold text-rose-700">Delete chauffeur account</p>
              <p className="text-xs text-muted">Removes the login, car, documents, routes and ratings for good. Past trips stay in passengers&apos; history without the chauffeur. Not possible while a trip is in progress.</p>
              <ActionButton action={deleteDriverAccount.bind(null, u.id)} variant="danger" confirm="Delete permanently? This cannot be undone.">Delete account</ActionButton>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
