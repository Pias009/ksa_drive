import Link from "next/link";
import { Logo } from "@/components/Logo";
import { Skyline } from "@/components/Skyline";
import { BRAND } from "@/lib/constants";
import { getUser } from "@/lib/auth";
import { homeFor, type Role } from "@/lib/session";

export async function Welcome() {
  const user = await getUser();
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 pt-5">
        <Logo />
        {user ? (
          <Link
            href={homeFor(user.role as Role)}
            className="rounded-full bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-700"
          >
            Go to {user.role === "ADMIN" || user.role === "SUPER_ADMIN" ? "Admin" : user.role === "DRIVER" ? "Driver Portal" : "Rides"} →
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
          <h1 className="text-4xl font-semibold leading-[1.08] tracking-tight text-ink sm:text-5xl">
            Your trip, your fare.
            <br />
            <span className="text-brand-600">Best-rated drivers.</span>
          </h1>
          <p className="mt-4 text-base text-muted sm:text-lg">{BRAND.tagline}. Inside Riyadh book district to district from 10 minutes ahead, or any trip 1 hour ahead. Our team assigns the best-rated verified driver.</p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          <JoinCard
            href="/join/passenger"
            title="Join as a Passenger"
            points={["Riyadh district to district from 10 min ahead", "Set your fare within a fair range, up to 5 stops", "Best-rated verified driver, pickup code safety"]}
            icon={<PersonIcon />}
            primary
          />
          <JoinCard
            href="/join/driver"
            title="Join as a Driver"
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
        ) : (
          <p className="mt-6 text-sm text-muted">
            Already have an account?{" "}
            <Link href="/login" className="font-semibold text-brand-700 underline-offset-4 hover:underline">
              Log in
            </Link>
          </p>
        )}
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
