import Link from "next/link";
import { AccountForm } from "@/components/AccountForm";
import { AuthShell, GoogleButton, googleEnabled } from "@/components/AuthShell";
import { signupDriver } from "@/lib/actions/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata = { title: "Join as a Driver" };

export default async function JoinDriver() {
  const cities = await db.city.findMany({ where: { enabled: true }, orderBy: { nameEn: "asc" } });
  return (
    <AuthShell
      title="Join as a Driver"
      sub="Step 1 of 5 · Create your account. Next you'll add your car, photos and documents, and your routes."
      step={<span className="text-xs font-medium text-muted">Driver sign-up</span>}
      footer={
        <>
          Looking for a ride? <Link href="/join/passenger" className="font-semibold text-brand-700">Join as a Passenger</Link>
          <span className="mx-2">·</span>
          <Link href="/login" className="font-semibold text-brand-700">Log in</Link>
        </>
      }
    >
      <ol className="mb-6 grid grid-cols-5 gap-1.5 text-[11px] text-muted">
        {["Account", "Car", "Documents", "Routes", "Submit"].map((s, i) => (
          <li key={s} className="text-center">
            <span className={`mb-1 block h-1.5 rounded-full ${i === 0 ? "bg-brand-600" : "bg-line"}`} />
            {s}
          </li>
        ))}
      </ol>
      <GoogleButton intent="driver" enabled={googleEnabled()} />
      <AccountForm action={signupDriver} cities={cities} submitLabel="Continue to car details" />
    </AuthShell>
  );
}
