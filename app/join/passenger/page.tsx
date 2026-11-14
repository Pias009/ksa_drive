import Link from "next/link";
import { AccountForm } from "@/components/AccountForm";
import { AuthShell } from "@/components/AuthShell";
import { signupPassenger } from "@/lib/actions/auth";
import { redirectIfLoggedIn } from "@/lib/auth";
import { countryList } from "@/lib/phone";

export const dynamic = "force-dynamic";

export const metadata = { title: "Join as a Customer" };

export default async function JoinPassenger() {
  await redirectIfLoggedIn();
  return (
    <AuthShell
      title="Join as a Customer"
      step={<Link href="/login?as=customer" className="flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-brand-700 transition-colors hover:bg-white/70">Log in</Link>}
    >
      <AccountForm action={signupPassenger} countries={countryList()} submitLabel="Create account" />
    </AuthShell>
  );
}
