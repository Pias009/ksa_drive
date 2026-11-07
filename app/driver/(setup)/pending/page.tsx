import { redirect } from "next/navigation";
import { LiveRefresh } from "@/components/LiveRefresh";
import { ButtonLink, Card } from "@/components/ui";
import { requireDriver } from "@/lib/auth";
import { DOC_LABEL } from "@/lib/constants";
import { getDriverFull } from "@/lib/driver-data";
import { fmtDateTime } from "@/lib/utils";

export const metadata = { title: "Verification" };

export default async function DriverPending() {
  const user = await requireDriver();
  const p = await getDriverFull(user.id);
  if (p.verification === "APPROVED") redirect("/driver");
  if (p.verification === "DRAFT") redirect("/driver/onboarding");
  const rejected = p.verification === "REJECTED";
  const rejectedDocs = p.documents.filter((d) => d.status === "REJECTED");

  return (
    <div className="space-y-5">
      <LiveRefresh seconds={15} />
      <Card className="overflow-hidden">
        <div className={`px-6 py-8 text-center ${rejected ? "bg-rose-50" : "bg-brand-50"}`}>
          <div className={`mx-auto mb-4 flex size-16 items-center justify-center rounded-full text-3xl ${rejected ? "bg-rose-100" : "animate-pulse-ring bg-white"}`}>
            {rejected ? "!" : "⏳"}
          </div>
          <h1 className="text-xl font-semibold">{rejected ? "Changes needed" : "Your documents are under review"}</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
            {rejected
              ? p.rejectReason ?? "Some documents need to be updated."
              : "Our team is checking your photo, ID, licence and car. You'll get a notification as soon as you're approved."}
          </p>
        </div>
        <ol className="space-y-3 px-6 py-5 text-sm">
          <Step done label="Account created" />
          <Step done label={`Submitted ${fmtDateTime(p.submittedAt)}`} />
          <Step done={false} active={!rejected} label="Admin verification" />
          <Step done={false} label="Go online and receive rides" />
        </ol>
      </Card>

      {rejectedDocs.length > 0 && (
        <Card className="p-5">
          <p className="mb-2 font-semibold">Please re-upload</p>
          <ul className="space-y-1 text-sm">
            {rejectedDocs.map((d) => (
              <li key={d.id}>
                <b>{DOC_LABEL[d.type]}</b>
                {d.note ? `: ${d.note}` : ""}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {rejected ? (
        <ButtonLink href="/driver/onboarding?step=docs" size="lg" className="w-full">Fix and resubmit</ButtonLink>
      ) : (
        <p className="text-center text-xs text-muted">This page refreshes automatically.</p>
      )}
    </div>
  );
}

function Step({ done, active, label }: { done: boolean; active?: boolean; label: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className={`flex size-6 items-center justify-center rounded-full text-xs font-bold ${done ? "bg-emerald-500 text-white" : active ? "bg-brand-600 text-white" : "bg-line text-muted"}`}>
        {done ? "✓" : ""}
      </span>
      <span className={done || active ? "text-ink" : "text-muted"}>{label}</span>
    </li>
  );
}
