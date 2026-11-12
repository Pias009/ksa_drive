import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, inputCls, PageTitle } from "@/components/ui";
import { broadcast } from "@/lib/actions/admin";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDateTime } from "@/lib/utils";

export const metadata = { title: "Broadcast" };

export default async function BroadcastPage() {
  await requireAdmin();
  const [cities, history] = await Promise.all([
    db.city.findMany({ where: { enabled: true }, orderBy: { nameEn: "asc" } }),
    db.auditLog.findMany({ where: { action: "BROADCAST" }, include: { admin: true }, orderBy: { createdAt: "desc" }, take: 15 }),
  ]);
  return (
    <div className="grid max-w-5xl gap-5 lg:grid-cols-2">
      <div>
        <PageTitle title="Broadcast" sub="Send an in-app notification to passengers and/or chauffeurs." />
        <Card className="p-5">
          <ActionForm action={broadcast} className="space-y-3" resetOnSuccess>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Audience">
                <select name="audience" className={inputCls}>
                  <option value="ALL">Everyone</option>
                  <option value="PASSENGERS">Passengers</option>
                  <option value="DRIVERS">Chauffeurs</option>
                </select>
              </Field>
              <Field label="City">
                <select name="cityId" className={inputCls}>
                  <option value="">All cities</option>
                  {cities.map((c) => <option key={c.id} value={c.id}>{c.nameEn}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Title"><input name="title" required maxLength={80} placeholder="e.g. Riyadh Season traffic tonight" className={inputCls} /></Field>
            <Field label="Message"><textarea name="body" required maxLength={300} rows={4} className={`${inputCls} h-auto py-2`} /></Field>
            <SubmitButton>Send notification</SubmitButton>
          </ActionForm>
        </Card>
      </div>
      <Card className="p-5 lg:mt-16 lg:self-start">
        <p className="mb-3 font-semibold">Recent broadcasts</p>
        {history.length === 0 && <p className="text-sm text-muted">None yet.</p>}
        <ul className="space-y-2 text-sm">
          {history.map((h) => <li key={h.id}><p>{h.details}</p><p className="text-xs text-muted">{h.admin.name} · {fmtDateTime(h.createdAt)}</p></li>)}
        </ul>
      </Card>
    </div>
  );
}
