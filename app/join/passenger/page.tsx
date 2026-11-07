import Link from "next/link";
import { AccountForm } from "@/components/AccountForm";
import { AuthShell, GoogleButton, googleEnabled } from "@/components/AuthShell";
import { signupPassenger } from "@/lib/actions/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata = { title: "Join as a Passenger" };

export default async function JoinPassenger() {
  const cities = await db.city.findMany({ where: { enabled: true }, orderBy: { nameEn: "asc" } });
  return (
    <AuthShell
      title="Join as a Passenger"
      sub="Book rides with multiple stops and set your own fair price."
      footer={
        <>
          Want to drive instead? <Link href="/join/driver" className="font-semibold text-brand-700">Join as a Driver</Link>
          <span className="mx-2">·</span>
          <Link href="/login" className="font-semibold text-brand-700">Log in</Link>
        </>
      }
    >
      <GoogleButton intent="passenger" enabled={googleEnabled()} />
      <AccountForm action={signupPassenger} cities={cities} submitLabel="Create passenger account" />
    </AuthShell>
  );
}
