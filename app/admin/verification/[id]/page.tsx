import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/admin/ActionButton";
import { DocReview } from "@/components/admin/DocReview";
import { RejectForm } from "@/components/admin/RejectForm";
import { RatingSummary } from "@/components/RatingSummary";
import { Avatar, Badge, Card, PageTitle, Stars } from "@/components/ui";
import { approveDriver, deleteDriverAccount, forceOffline } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { DAY_NAMES, DOC_TYPES } from "@/lib/constants";
import { db } from "@/lib/db";
import { fileUrl } from "@/lib/uploads";
import { cn, fmtDate, fmtDateTime, nowMs, parseJSON } from "@/lib/utils";

export const metadata = { title: "Review chauffeur" };

export default async function ReviewDriver({ params }: PageProps<"/admin/verification/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const d = await db.driverProfile.findUnique({
    where: { id },
    include: {
      user: { include: { city: true } },
      category: true,
      currentPlace: true,
      documents: true,
      routes: { include: { points: { include: { place: true }, orderBy: { order: "asc" } } } },
    },
  });
  if (!d) notFound();
  const [rides, services] = await Promise.all([
    db.ride.groupBy({ by: ["status"], where: { driverId: d.userId }, _count: true }),
    db.service.findMany(),
  ]);
  const svc = parseJSON<string[]>(d.services, []).map((k) => services.find((s) => s.key === k)?.label ?? k);
  const now = nowMs();
  const expired = (x: Date | null) => x && x.getTime() < now;
  const tone = { DRAFT: "bg-stone-200 text-stone-700", PENDING: "bg-amber-100 text-amber-800", APPROVED: "bg-emerald-100 text-emerald-800", REJECTED: "bg-rose-100 text-rose-800" }[d.verification];

  return (
    <div className="space-y-5">
      <Link href="/admin/verification" className="text-sm text-muted hover:text-ink">← Verification queue</Link>
      <PageTitle
        title={d.user.name}
        sub={<>Chauffeur · {d.user.city?.nameEn} · joined {fmtDate(d.user.createdAt)} · <Link href={`/admin/users/${d.userId}`} className="text-brand-700 underline">user profile</Link></>}
        action={<Badge className={cn("text-sm", tone)}>{d.verification}</Badge>}
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Card className="p-5">
            <p className="mb-4 font-semibold">Photos & documents</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {DOC_TYPES.map((t) => {
                const doc = d.documents.find((x) => x.type === t.type);
                return <DocReview key={t.type} label={t.label} required={t.required} doc={doc ? { id: doc.id, url: fileUrl(doc.file), status: doc.status, note: doc.note, uploaded: fmtDateTime(doc.createdAt) } : null} />;
              })}
            </div>
          </Card>

          <RatingSummary userId={d.userId} />

          <Card className="p-5">
            <p className="mb-3 font-semibold">Routes</p>
            {d.routes.length === 0 && <p className="text-sm text-muted">No routes. {d.acceptAnywhere ? "Accepts rides anywhere in the city." : ""}</p>}
            <ul className="space-y-2">
              {d.routes.map((r) => (
                <li key={r.id} className="rounded-xl bg-cream px-3 py-2 text-sm">
                  <b>{r.points.map((p) => p.place.nameEn).join(" → ")}</b>
                  <span className="block text-xs text-muted">
                    {parseJSON<number[]>(r.days, []).map((x) => DAY_NAMES[x]).join(", ")} · {r.startTime}–{r.endTime} {r.active ? "" : "· paused"}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card className="p-5">
            <div className="mb-4 flex items-center gap-3">
              <Avatar name={d.user.name} src={d.user.photo} size={56} />
              <div>
                <p className="font-semibold">{d.user.name}</p>
                <p className="text-sm text-muted">{d.user.gender === "FEMALE" ? "Female" : d.user.gender === "MALE" ? "Male" : "—"} · {d.user.phone}</p>
                <Stars value={d.user.avgRating} count={d.user.ratingCount} />
              </div>
            </div>
            <dl className="space-y-1.5 text-sm">
              <Row k="Email" v={d.user.email} />
              <Row k="Car" v={`${d.carColor ?? ""} ${d.carMake ?? ""} ${d.carModel ?? ""} ${d.carYear ?? ""}`} />
              <Row k="Plate" v={<span className="rounded bg-ink px-1.5 font-mono text-white">{d.plateNumber ?? "—"}</span>} />
              <Row k="Category" v={`${d.category?.name ?? "—"} · ${d.seats} seats`} />
              <Row k="Services" v={svc.join(", ") || "—"} />
              <Row k={d.idType === "RESIDENT" ? "Iqama" : d.idType === "CITIZEN" ? "National ID" : "National ID / Iqama"} v={<span className="font-mono">{d.nationalId ?? "—"}</span>} />
              <Row k="Date of birth" v={d.birthDate ? fmtDate(d.birthDate) : "—"} />
              <Row k="Driving experience" v={d.experienceYears ? `${d.experienceYears}+ years` : "—"} />
              <Row k="Languages" v={parseJSON<string[]>(d.languages, []).join(", ") || "—"} />
              <Row k="Licence" v={<span className={cn(expired(d.licenseExpiry) && "text-rose-600")}>{d.licenseNo ?? "—"} · exp {fmtDate(d.licenseExpiry)}</span>} />
              <Row k="Istimara" v={d.registrationNo ?? "—"} />
              <Row k="Insurance exp." v={<span className={cn(expired(d.insuranceExpiry) && "text-rose-600")}>{fmtDate(d.insuranceExpiry)}</span>} />
              <Row k="Status now" v={`${d.availability}${d.currentPlace ? ` · ${d.currentPlace.nameEn}` : ""}`} />
              <Row k="Rides" v={rides.map((r) => `${r._count} ${r.status.toLowerCase()}`).join(", ") || "none"} />
            </dl>
          </Card>

          <Card className="space-y-3 p-5">
            <p className="font-semibold">Decision</p>
            {d.rejectReason && d.verification === "REJECTED" && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">Last reason: {d.rejectReason}</p>}
            {d.verification !== "APPROVED" && (
              <ActionButton action={approveDriver.bind(null, d.id)} variant="primary" size="md" confirm="Approve this chauffeur?" className="w-full">
                ✓ Approve chauffeur
              </ActionButton>
            )}
            <RejectForm profileId={d.id} label={d.verification === "APPROVED" ? "Suspend verification" : "Request changes / reject"} />
            {d.availability === "ONLINE" && (
              <ActionButton action={forceOffline.bind(null, d.id)} variant="ghost">Force offline</ActionButton>
            )}
            <div className="border-t border-line pt-3">
              <ActionButton action={deleteDriverAccount.bind(null, d.userId)} variant="danger" confirm="Delete this chauffeur permanently? This cannot be undone.">Delete chauffeur account</ActionButton>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="shrink-0 text-muted">{k}</dt>
      <dd className="text-right">{v}</dd>
    </div>
  );
}
