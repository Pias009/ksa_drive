import Link from "next/link";
import { AccountForm } from "@/components/AccountForm";
import { AuthShell, GoogleButton, googleEnabled } from "@/components/AuthShell";
import { signupDriver } from "@/lib/actions/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata = { title: "Join as a Driver" };

const FALLBACK_CITIES = [
  { id: "cmw67cwt900008ujfvxoh81xt", nameEn: "Riyadh", nameAr: "الرياض" },
  { id: "cmw67cxwn00348ujftif903vf", nameEn: "Jeddah", nameAr: "جدة" },
  { id: "cmw67cy39003p8ujflvdki83t", nameEn: "Makkah", nameAr: "مكة المكرمة" },
  { id: "cmw67cy7s00438ujfb46dpn3u", nameEn: "Madinah", nameAr: "المدينة المنورة" },
  { id: "cmw67cybj004f8ujfezz1yaf0", nameEn: "Dammam", nameAr: "الدمام" },
];

export default async function JoinDriver() {
  let cities: { id: string; nameEn: string; nameAr: string }[] = [];
  try {
    cities = await db.city.findMany({ where: { enabled: true }, orderBy: { nameEn: "asc" } });
  } catch (e) {
    console.error("Failed to load cities:", e);
  }

  if (cities.length === 0) {
    cities = FALLBACK_CITIES;
  }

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
