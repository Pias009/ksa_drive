import Link from "next/link";
import { redirect } from "next/navigation";
import { CarForm } from "@/components/driver/CarForm";
import { DocDetailsForm } from "@/components/driver/DocDetailsForm";
import { DocsUploader } from "@/components/driver/DocsUploader";
import { RoutesEditor } from "@/components/driver/RoutesEditor";
import { SubmitVerification } from "@/components/driver/SubmitVerification";
import { ButtonLink, Card } from "@/components/ui";
import { requireDriver } from "@/lib/auth";
import { DOC_TYPES } from "@/lib/constants";
import { db } from "@/lib/db";
import { detailsForClient, docsForClient, getDriverFull, routesForClient } from "@/lib/driver-data";
import { cn } from "@/lib/utils";

export const metadata = { title: "Chauffeur sign-up" };

const STEPS = [
  { key: "car", label: "Car" },
  { key: "docs", label: "Documents" },
  { key: "routes", label: "Routes" },
  { key: "review", label: "Submit" },
] as const;

export default async function DriverOnboarding({ searchParams }: PageProps<"/driver/onboarding">) {
  const user = await requireDriver();
  const p = await getDriverFull(user.id);
  if (p.verification === "APPROVED") redirect("/driver");
  if (p.verification === "PENDING") redirect("/driver/pending");

  const sp = await searchParams;
  const hasCar = Boolean(p.plateNumber && p.categoryId);
  const requiredDocs = DOC_TYPES.filter((d) => d.required);
  const docsDone = requiredDocs.every((d) => p.documents.some((x) => x.type === d.type)) && Boolean(p.nationalId && p.licenseNo);
  const routesDone = p.routes.length > 0 || p.acceptAnywhere;
  const fallback = !hasCar ? "car" : !docsDone ? "docs" : p.routes.length === 0 ? "routes" : "review";
  const step = (STEPS.find((s) => s.key === sp.step)?.key ?? fallback) as (typeof STEPS)[number]["key"];
  const done = { car: hasCar, docs: docsDone, routes: routesDone, review: false };
  const idx = STEPS.findIndex((s) => s.key === step);

  const [categories, services] = await Promise.all([
    db.carCategory.findMany({ where: { enabled: true }, orderBy: { sort: "asc" } }),
    db.service.findMany({ where: { enabled: true } }),
  ]);

  return (
    <div>
      <p className="text-sm text-muted">Chauffeur sign-up · step {idx + 2} of 5</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">
        {step === "car" && "Your car"}
        {step === "docs" && "Photos & documents"}
        {step === "routes" && "Your usual routes"}
        {step === "review" && "Review & submit"}
      </h1>
      {p.verification === "REJECTED" && (
        <div className="mt-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800 ring-1 ring-rose-200">
          <b>Changes needed:</b> {p.rejectReason ?? "Please check your documents."} Fix the items below and submit again.
        </div>
      )}

      <nav className="mt-5 grid grid-cols-4 gap-1.5" aria-label="Steps">
        {STEPS.map((s, i) => (
          <Link key={s.key} href={`?step=${s.key}`} className="group text-center text-xs">
            <span className={cn("mb-1 block h-1.5 rounded-full", i === idx ? "bg-brand-600" : done[s.key] ? "bg-brand-300" : "bg-line")} />
            <span className={cn(i === idx ? "font-semibold text-brand-700" : "text-muted group-hover:text-ink")}>
              {done[s.key] && i !== idx ? "✓ " : ""}
              {s.label}
            </span>
          </Link>
        ))}
      </nav>

      <div className="mt-6">
        {step === "car" && (
          <CarForm car={p} categories={categories} services={services} next="/driver/onboarding?step=docs" submitLabel="Save & continue" />
        )}

        {step === "docs" && (
          <div className="space-y-6">
            <p className="text-sm text-muted">For everyone&apos;s safety, our team checks every chauffeur. Photos must be clear and readable. They&apos;re only visible to admins (your profile photo is shown to passengers).</p>
            <DocsUploader docs={docsForClient(p)} />
            <Card className="p-4">
              <p className="mb-3 font-semibold">Document numbers</p>
              <DocDetailsForm d={detailsForClient(p)} next="/driver/onboarding?step=routes" submitLabel="Save & continue" />
            </Card>
          </div>
        )}

        {step === "routes" && (
          <div className="space-y-4">
            <p className="text-sm text-muted">Tell us where you usually drive. Passengers going your way are sent to you first.</p>
            <RoutesEditor routes={routesForClient(p)} cityId={user.cityId} acceptAnywhere={p.acceptAnywhere} />
            <ButtonLink href="?step=review" size="lg" className="w-full">Continue to review</ButtonLink>
          </div>
        )}

        {step === "review" && (
          <div className="space-y-3">
            <ReviewRow ok={hasCar} title="Car" href="?step=car" detail={hasCar ? `${p.carMake} ${p.carModel} ${p.carYear ?? ""} · ${p.plateNumber} · ${p.category?.name} · ${p.seats} seats · ${p.hasAC ? "AC" : "Non-AC"}` : "Add car details"} />
            <ReviewRow
              ok={docsDone}
              title="Photos & documents"
              href="?step=docs"
              detail={`${p.documents.length} of ${DOC_TYPES.length} uploaded${p.nationalId ? " · ID number added" : " · ID number missing"}`}
            />
            <ReviewRow
              ok={routesDone}
              title="Routes"
              href="?step=routes"
              detail={p.routes.length ? p.routes.map((r) => r.points.map((x) => x.place.nameEn).join(" → ")).join(" | ") : p.acceptAnywhere ? "Anywhere in your city" : "Add a route"}
            />
            <SubmitVerification disabled={!hasCar || !docsDone || !routesDone} />
          </div>
        )}
      </div>
    </div>
  );
}

function ReviewRow({ ok, title, detail, href }: { ok: boolean; title: string; detail: string; href: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-line hover:ring-brand-300">
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold", ok ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700")}>
        {ok ? "✓" : "!"}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        <span className="block truncate text-sm text-muted">{detail}</span>
      </span>
      <span className="text-sm text-brand-700">Edit</span>
    </Link>
  );
}
