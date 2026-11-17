import Link from "next/link";
import { AdminSessionNotice } from "@/components/AdminSessionNotice";
import { ChauffeurSignupForm } from "@/components/driver/ChauffeurSignupForm";
import { Icon } from "@/components/icons";
import { Logo } from "@/components/Logo";
import { Skyline } from "@/components/Skyline";
import { redirectIfLoggedIn } from "@/lib/auth";

export const metadata = { title: "Join as a Chauffeur" };

const REQUIREMENTS = [
  "A Saudi mobile number (+966)",
  "Saudi National ID or a valid Iqama",
  "A valid Saudi driving licence",
  "A car registered in Saudi Arabia, with insurance",
];

const NEXT_STEPS = ["Your car", "Photos & documents", "Your usual routes", "Review & submit"];

/** Chauffeur sign-up: its own page (not the shared customer card). Saudi Arabia only, no city. */
export default async function JoinDriver() {
  const admin = await redirectIfLoggedIn();
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-sand-light/40">
      {admin && <div className="px-5"><AdminSessionNotice name={admin.name} /></div>}
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 pt-5">
        <Link href="/welcome" aria-label="Home">
          <Logo />
        </Link>
        <Link href="/login?as=chauffeur" className="flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-brand-700 transition-colors hover:bg-white/70">
          Log in
        </Link>
      </header>

      <main className="relative z-10 mx-auto grid w-full max-w-5xl flex-1 gap-8 px-5 pb-48 pt-8 lg:grid-cols-[1fr_1.15fr] lg:gap-12">
        <aside className="animate-fade-up lg:sticky lg:top-8 lg:self-start">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-medium text-brand-700 ring-1 ring-line">
            <Icon name="wheel" size={14} /> Chauffeur sign-up · step 1 of 5
          </p>
          <h1 className="text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-4xl">Drive with Riyadh Chauffeur</h1>
          <p className="mt-3 text-base text-muted">
            We take bookings across Saudi Arabia: inside Riyadh and between Riyadh, Dammam, Al Qassim, Makkah, Madinah and Jeddah. You don&apos;t pick a city: our
            team assigns rides on the routes you drive.
          </p>

          <div className="mt-6 rounded-3xl bg-brand-900 p-5 text-white">
            <p className="flex items-center gap-2 font-semibold">
              <Icon name="flag" size={18} className="text-sand" /> Saudi Arabia only
            </p>
            <ul className="mt-3 space-y-2 text-sm text-white/85">
              {REQUIREMENTS.map((r) => (
                <li key={r} className="flex gap-2">
                  <span aria-hidden className="text-sand">✓</span> {r}
                </li>
              ))}
            </ul>
          </div>

          <ol className="mt-6 hidden space-y-2 text-sm text-muted lg:block">
            <li className="font-semibold text-brand-700">1. Your details (this page)</li>
            {NEXT_STEPS.map((s, i) => (
              <li key={s}>
                {i + 2}. {s}
              </li>
            ))}
          </ol>
        </aside>

        <div>
          <ChauffeurSignupForm />
          <p className="mt-5 text-center text-sm text-muted">
            Already a chauffeur?{" "}
            <Link href="/login?as=chauffeur" className="font-semibold text-brand-700 hover:underline">
              Log in
            </Link>
          </p>
        </div>
      </main>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 sm:h-48">
        <Skyline className="h-full w-full" />
      </div>
    </div>
  );
}
