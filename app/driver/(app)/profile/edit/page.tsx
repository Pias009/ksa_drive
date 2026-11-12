import Link from "next/link";
import { CarForm } from "@/components/driver/CarForm";
import { DocDetailsForm } from "@/components/driver/DocDetailsForm";
import { DocsUploader } from "@/components/driver/DocsUploader";
import { ProfileForms } from "@/components/ProfileForms";
import { RatingSummary } from "@/components/RatingSummary";
import { Alert, Card, PageTitle } from "@/components/ui";
import { requireDriver } from "@/lib/auth";
import { db } from "@/lib/db";
import { detailsForClient, docsForClient, getDriverFull } from "@/lib/driver-data";
import { fmtDate, nowMs } from "@/lib/utils";

export const metadata = { title: "Profile & car" };

export default async function DriverProfileEdit() {
  const user = await requireDriver();
  const p = await getDriverFull(user.id);
  const [categories, services] = await Promise.all([
    db.carCategory.findMany({ where: { enabled: true }, orderBy: { sort: "asc" } }),
    db.service.findMany({ where: { enabled: true } }),
  ]);
  const now = nowMs();
  const soon = (d: Date | null) => d && d.getTime() - now < 30 * 86400_000;

  return (
    <div className="max-w-2xl space-y-6">
      <Link href="/driver/profile" className="inline-flex min-h-10 items-center gap-1 text-sm text-black/60 hover:text-black">← You</Link>
      <PageTitle title="Profile & car" sub={`Verified chauffeur since ${fmtDate(p.verifiedAt)}`} />
      {(soon(p.licenseExpiry) || soon(p.insuranceExpiry)) && (
        <Alert tone="warn">
          {soon(p.licenseExpiry) && <>Your driving licence expires {fmtDate(p.licenseExpiry)}. </>}
          {soon(p.insuranceExpiry) && <>Your insurance expires {fmtDate(p.insuranceExpiry)}. </>}
          Upload renewed documents below.
        </Alert>
      )}
      <RatingSummary userId={user.id} title="Your rating" showPriorityNote />
      <ProfileForms user={{ name: user.name, phone: user.phone ?? "", cityId: user.cityId ?? "", email: user.email, hasPassword: Boolean(user.passwordHash) }} cities={[]} />
      <Card className="p-5">
        <p className="mb-4 font-semibold">Car</p>
        <CarForm car={p} categories={categories} services={services} submitLabel="Save car details" warnReview />
      </Card>
      <Card id="documents" className="scroll-mt-24 p-5">
        <p className="mb-1 font-semibold">Photos & documents</p>
        <p className="mb-4 text-xs text-muted">Uploading a new document sends your account back for review.</p>
        <DocsUploader docs={docsForClient(p)} />
        <div className="mt-5">
          <DocDetailsForm d={detailsForClient(p)} submitLabel="Save document numbers" />
        </div>
      </Card>
    </div>
  );
}
