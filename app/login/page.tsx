import Link from "next/link";
import { AuthShell, GoogleButton, googleEnabled } from "@/components/AuthShell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Alert, Field, inputCls } from "@/components/ui";
import { login, logout } from "@/lib/actions/auth";
import { getUser } from "@/lib/auth";
import { homeFor, type Role } from "@/lib/session";

export const metadata = { title: "Log in" };

const ERRORS: Record<string, string> = {
  google_not_configured: "Google sign-in isn't configured yet. Use email and password.",
  no_account: "No account found for that Google email. Join as a Passenger or Driver first.",
  suspended: "Your account is suspended. Contact support.",
  google_state: "Google sign-in expired. Please try again.",
  google_token: "Google sign-in failed. Please try again.",
  google_profile: "Couldn't read your Google profile.",
  google_email: "Your Google email isn't verified.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? ERRORS[sp.error] : undefined;
  const next = typeof sp.next === "string" ? sp.next : "";
  const currentUser = await getUser();

  return (
    <AuthShell
      title="Welcome back"
      sub="Log in as a passenger, driver or admin."
      footer={
        <>
          New here? <Link href="/join/passenger" className="font-semibold text-brand-700">Join as a Passenger</Link>
          <span className="mx-2">·</span>
          <Link href="/join/driver" className="font-semibold text-brand-700">Join as a Driver</Link>
        </>
      }
    >
      {currentUser && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-50 p-3.5 text-xs text-brand-900 ring-1 ring-brand-200">
          <div>
            <p className="font-semibold">Signed in as {currentUser.name}</p>
            <p className="text-muted capitalize">{currentUser.role.toLowerCase().replace("_", " ")}</p>
          </div>
          <div className="flex items-center gap-2">
            <Link href={homeFor(currentUser.role as Role)} className="rounded-lg bg-white px-2.5 py-1.5 font-medium shadow-sm ring-1 ring-line hover:bg-stone-50">
              Dashboard →
            </Link>
            <form action={logout}>
              <button className="rounded-lg bg-rose-50 px-2.5 py-1.5 font-medium text-rose-700 hover:bg-rose-100">
                Log out
              </button>
            </form>
          </div>
        </div>
      )}
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <GoogleButton intent="login" enabled={googleEnabled()} />
      <ActionForm action={login} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <Field label="Email or mobile number">
          <input name="identifier" required autoComplete="username" className={inputCls} placeholder="you@example.com or 05X XXX XXXX" />
        </Field>
        <Field label="Password">
          <input name="password" type="password" required autoComplete="current-password" className={inputCls} />
        </Field>
        <SubmitButton size="lg" className="w-full" pendingText="Logging in…">
          Log in
        </SubmitButton>
        <p className="text-center text-xs text-muted">Forgot your password? Contact support and we&apos;ll reset it.</p>
      </ActionForm>
      {process.env.NODE_ENV !== "production" && (
        <div className="mt-6 rounded-xl bg-sand-light p-4 text-xs text-brand-800 ring-1 ring-sand">
          <p className="mb-1 font-semibold">Demo accounts</p>
          <p>Passenger: passenger@onthego.sa / password123</p>
          <p>Driver: driver@onthego.sa / password123</p>
          <p>Admin: admin@onthego.sa / admin12345</p>
        </div>
      )}
    </AuthShell>
  );
}
