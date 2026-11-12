import Link from "next/link";
import { Logo } from "@/components/Logo";
import { Skyline } from "@/components/Skyline";
import { getUser } from "@/lib/auth";
import { homeFor, type Role } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { leadLabel } from "@/lib/utils";
import { Icon } from "@/components/icons";

export async function Welcome() {
  const [user, settings] = await Promise.all([getUser(), getSettings()]);
  // Ride inside Riyadh: passengers (and admins) go straight to that booking page; visitors log in first and land there.
  const districtHref = "/ride/book/district";
  const showInstant = !user || user.role !== "DRIVER";
  const instantHref = user ? districtHref : `/login?next=${encodeURIComponent(districtHref)}`;
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 pt-5">
        <Logo />
        {user ? (
          <Link
            href={homeFor(user.role as Role)}
            className="rounded-full bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-700"
          >
            Go to {user.role === "ADMIN" || user.role === "SUPER_ADMIN" ? "Admin" : user.role === "DRIVER" ? "Chauffeur Portal" : "Rides"} →
          </Link>
        ) : (
          <Link href="/login" className="rounded-full px-4 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50">
            Log in
          </Link>
        )}
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col px-5 pb-48 pt-10 sm:pt-16">
        <div className="animate-fade-up max-w-xl">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-medium text-brand-700 ring-1 ring-line">
            <span className="size-1.5 rounded-full bg-emerald-500" /> Ride sharing across Saudi Arabia
          </p>
          <h1 className="text-4xl font-semibold leading-[1.08] tracking-tight text-ink sm:text-5xl">Riyadh Chauffeur.</h1>

          {showInstant && (
            <Link
              href={instantHref}
              className="group mt-7 flex w-full max-w-md items-center gap-4 rounded-2xl bg-brand-900 p-3 pr-5 text-white shadow-lg shadow-brand-900/20 transition hover:-translate-y-0.5 hover:bg-brand-800 active:scale-[0.99] sm:w-auto"
            >
              <span className="relative flex size-12 shrink-0 items-center justify-center rounded-xl bg-sand text-brand-800">
                <Icon name="car" size={24} strokeWidth={2} />
                <span aria-hidden className="absolute -right-1 -top-1 flex size-3">
                  <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/70" />
                  <span className="relative size-3 rounded-full bg-emerald-400 ring-2 ring-brand-900" />
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold leading-tight">Ride inside Riyadh</span>
                <span className="mt-0.5 block text-sm text-white/70">Malls, centres & places · book {leadLabel(settings.riyadhMinLeadMin)} ahead</span>
              </span>
              <span aria-hidden className="text-xl text-sand transition group-hover:translate-x-1">→</span>
            </Link>
          )}
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          <JoinCard
            href="/login?as=customer"
            title="Join as a Customer"
            points={[
              `Inside Riyadh & hourly: book ${leadLabel(Math.max(settings.riyadhMinLeadMin, settings.hourlyMinLeadMin))} ahead`,
              `City to city: book ${leadLabel(settings.intercityMinLeadMin)} ahead`,
              "Set your fare within a fair range, up to 5 stops",
              "Best-rated verified chauffeur, pickup code safety",
            ]}
            icon={<PersonIcon />}
            primary
          />
          <JoinCard
            href="/login?as=chauffeur"
            title="Join as a Chauffeur"
            points={["Get rides assigned on the routes you drive", "Accept or decline each assigned ride", "Top ratings get top priority"]}
            icon={<WheelIcon />}
          />
        </div>

        {user ? (
          <p className="mt-6 text-sm text-muted">
            Signed in as <span className="font-semibold text-brand-700">{user.name}</span>.{" "}
            <Link href={homeFor(user.role as Role)} className="font-semibold text-brand-700 underline underline-offset-4">
              Open dashboard →
            </Link>
          </p>
        ) : null}

        <section aria-labelledby="admin-panel" className="mt-6 flex flex-wrap items-center gap-4 rounded-3xl bg-brand-900 p-5 text-white sm:max-w-md">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-sand">
            <Icon name="lock" size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="admin-panel" className="font-semibold">Admin Panel</h2>
            <p className="text-sm text-white/70">For our team only: bookings, chauffeurs and settings.</p>
          </div>
          <Link
            href={user && (user.role === "ADMIN" || user.role === "SUPER_ADMIN") ? "/admin" : "/login?admin=1"}
            className="rounded-full bg-sand px-4 py-2 text-sm font-semibold text-brand-900 transition hover:bg-white"
          >
            Open →
          </Link>
        </section>
      </main>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 sm:h-56">
        <Skyline className="h-full w-full" />
      </div>
      <footer className="absolute inset-x-0 bottom-2 z-10 flex justify-center gap-4 text-xs text-brand-700/80">
        <Link href="/about" className="hover:underline">About</Link>
        <Link href="/terms" className="hover:underline">Terms</Link>
        <Link href="/privacy" className="hover:underline">Privacy</Link>
        <Link href="/support" className="hover:underline">Support</Link>
      </footer>
    </div>
  );
}

function JoinCard({ href, title, points, icon, primary }: { href: string; title: string; points: string[]; icon: React.ReactNode; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={`group animate-fade-up relative flex flex-col rounded-3xl p-6 transition hover:-translate-y-0.5 ${
        primary ? "bg-brand-600 text-white shadow-lg shadow-brand-900/15 hover:bg-brand-700" : "bg-white text-ink ring-1 ring-line hover:ring-brand-300"
      }`}
    >
      <div className={`mb-5 inline-flex size-12 items-center justify-center rounded-2xl ${primary ? "bg-white/15" : "bg-brand-50 text-brand-600"}`}>{icon}</div>
      <h2 className="text-xl font-semibold">{title}</h2>
      <ul className={`mt-3 space-y-1.5 text-sm ${primary ? "text-white/85" : "text-muted"}`}>
        {points.map((p) => (
          <li key={p} className="flex gap-2">
            <span aria-hidden>✓</span> {p}
          </li>
        ))}
      </ul>
      <span className={`mt-6 inline-flex items-center gap-1 text-sm font-semibold ${primary ? "text-sand" : "text-brand-600"}`}>
        Get started <span className="transition group-hover:translate-x-1">→</span>
      </span>
    </Link>
  );
}

function PersonIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </svg>
  );
}

function WheelIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M12 3v6.5M4.5 15.5l5.3-2.3M19.5 15.5l-5.3-2.3" />
    </svg>
  );
}
