import Link from "next/link";
import { AuthShell } from "@/components/AuthShell";
import { FloatField } from "@/components/auth/FloatField";
import { ActionForm, SubmitButton } from "@/components/forms";
import { requestPasswordReset } from "@/lib/actions/auth";

export const metadata = { title: "Forgot password" };

/** Ask the team to reset a password. They call back with a temporary one (no email/SMS service). */
export default async function ForgotPasswordPage({ searchParams }: PageProps<"/forgot-password">) {
  const sp = await searchParams;
  const as = sp.as === "chauffeur" || sp.as === "customer" ? sp.as : null;
  const loginHref = as ? `/login?as=${as}` : "/login";
  return (
    <AuthShell
      title="Forgot password?"
      sub="Enter the email or mobile number on your account. Our team will call you with a temporary password."
      footer={
        <Link href={loginHref} className="inline-flex min-h-11 items-center font-semibold text-brand-700 hover:underline">
          ← Back to log in
        </Link>
      }
    >
      <ActionForm action={requestPasswordReset} resetOnSuccess className="space-y-3">
        <FloatField name="identifier" label="Email or mobile" icon="user" required autoComplete="username" />
        <SubmitButton size="lg" className="w-full rounded-2xl" pendingText="Sending…">
          Send reset request
        </SubmitButton>
      </ActionForm>
      <p className="mt-4 text-xs text-muted">
        Need help sooner? Visit{" "}
        <Link href="/support" className="font-medium text-brand-700 hover:underline">
          Support
        </Link>
        .
      </p>
    </AuthShell>
  );
}
