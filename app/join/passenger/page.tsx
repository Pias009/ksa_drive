import Link from "next/link";
import { AccountForm } from "@/components/AccountForm";
import { AuthShell, GoogleButton, googleEnabled } from "@/components/AuthShell";
import { signupPassenger } from "@/lib/actions/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata = { title: "Join as a Passenger" };

const FALLBACK_CITIES = [
  { id: "cmw67cwt900008ujfvxoh81xt", nameEn: "Riyadh", nameAr: "الرياض" },
  { id: "cmw67cxwn00348ujftif903vf", nameEn: "Jeddah", nameAr: "جدة" },
  { id: "cmw67cy39003p8ujflvdki83t", nameEn: "Makkah", nameAr: "مكة المكرمة" },
  { id: "cmw67cy7s00438ujfb46dpn3u", nameEn: "Madinah", nameAr: "المدينة المنورة" },
  { id: "cmw67cybj004f8ujfezz1yaf0", nameEn: "Dammam", nameAr: "الدمام" },
];

export default async function JoinPassenger() {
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
