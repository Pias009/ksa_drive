import Link from "next/link";
import { AccountForm } from "@/components/AccountForm";
import { AuthShell } from "@/components/AuthShell";
import { signupPassenger } from "@/lib/actions/auth";
import { db } from "@/lib/db";
import { countryList } from "@/lib/phone";

export const dynamic = "force-dynamic";

export const metadata = { title: "Join as a Customer" };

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
      title="Join as a Customer"
      tabs="passenger"
      step={<Link href="/login" className="flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-brand-700 transition-colors hover:bg-white/70">Log in</Link>}
    >
      <AccountForm action={signupPassenger} cities={cities} countries={countryList()} submitLabel="Create account" />
    </AuthShell>
  );
}
