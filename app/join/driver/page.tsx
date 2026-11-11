import Link from "next/link";
import { AccountForm } from "@/components/AccountForm";
import { AuthShell } from "@/components/AuthShell";
import { signupDriver } from "@/lib/actions/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata = { title: "Join as a Shofer" };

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
      title="Join as a Shofer"
      tabs="driver"
      step={<Link href="/login" className="flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-brand-700 transition-colors hover:bg-white/70">Log in</Link>}
    >
      <div className="mb-4 flex items-center gap-3">
        <span className="sr-only">Step 1 of 5</span>
        <ol aria-hidden className="grid flex-1 grid-cols-5 gap-1.5">
          {[0, 1, 2, 3, 4].map((i) => (
            <li key={i} className={`relative h-1.5 overflow-hidden rounded-full ${i === 0 ? "bg-brand-600" : "bg-line"}`}>
              {i === 0 && <span className="auth-shimmer absolute inset-0" />}
            </li>
          ))}
        </ol>
        <span aria-hidden className="text-xs font-semibold tabular-nums text-brand-700">1/5</span>
      </div>
      <AccountForm action={signupDriver} cities={cities} submitLabel="Continue" />
    </AuthShell>
  );
}
