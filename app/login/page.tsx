import Link from "next/link";
import { PasswordField } from "@/components/AccountForm";
import { AuthShell } from "@/components/AuthShell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { FloatField } from "@/components/auth/FloatField";
import { Icon } from "@/components/icons";
import { Alert } from "@/components/ui";
import { login, logout } from "@/lib/actions/auth";
import { getUser } from "@/lib/auth";
import { homeFor, type Role } from "@/lib/session";

export const metadata = { title: "Log in" };

const ERRORS: Record<string, string> = {
  suspended: "Your account is suspended. Contact support.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? ERRORS[sp.error] : undefined;
  const next = typeof sp.next === "string" ? sp.next : "";
  const isAdminLogin = next.startsWith("/admin") || sp.admin === "1" || sp.intent === "admin";
  const currentUser = await getUser();
  // "Join as a Customer / Chauffeur" on the home page land here; "Create account" opens the matching sign-up
  const as = sp.as === "chauffeur" ? "chauffeur" : sp.as === "customer" ? "customer" : null;
  const signupHref = as === "chauffeur" ? "/join/driver" : "/join/passenger";

  return (
    <AuthShell
      title={isAdminLogin ? "Admin Panel" : as === "chauffeur" ? "Chauffeur log in" : as === "customer" ? "Customer log in" : "Welcome back"}
      sub={isAdminLogin ? "Sign in with your admin account." : as === "chauffeur" ? "Log in to see your rides and assignments." : as === "customer" ? "Log in to book and manage your rides." : "Log in to your goti account."}
      step={isAdminLogin ? <span className="rounded-full bg-brand-800 px-3 py-1 text-xs font-semibold text-white">Admin Only</span> : undefined}
      footer={
        isAdminLogin ? (
          <Link href="/welcome" className="inline-flex min-h-11 items-center font-medium text-brand-700 hover:underline">
            ← Back to main site
          </Link>
        ) : (
          <>
            New to goti?{" "}
            <Link href={signupHref} className="inline-flex min-h-11 items-center font-semibold text-brand-700 hover:underline">
              Create an account
            </Link>
          </>
        )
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

      <ActionForm action={login} className="auth-stagger space-y-3">
        <input type="hidden" name="next" value={next || (isAdminLogin ? "/admin" : "")} />
        <FloatField name="identifier" label={isAdminLogin ? "Admin email" : "Email or mobile"} icon={isAdminLogin ? "mail" : "user"} required autoComplete="username" />
        <PasswordField existing />
        {!isAdminLogin && (
          <div className="-mt-2 mb-1 flex justify-end">
            <Link href={`/forgot-password${as ? `?as=${as}` : ""}`} className="inline-flex min-h-11 items-center px-1 text-sm font-medium text-brand-700 hover:underline">
              Forgot password?
            </Link>
          </div>
        )}
        <SubmitButton size="lg" className="group w-full rounded-2xl" pendingText={isAdminLogin ? "Authenticating admin…" : "Logging in…"}>
          {isAdminLogin ? "Sign in to Admin Console" : "Log in"}
          <Icon name="arrowRight" size={19} className="transition-transform group-hover:translate-x-1" />
        </SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}
