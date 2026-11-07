import { ActionButton } from "@/components/admin/ActionButton";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, inputCls, PageTitle } from "@/components/ui";
import { addAdmin, removeAdmin } from "@/lib/actions/admin";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/utils";

export const metadata = { title: "Admin accounts" };

export default async function AdminsPage() {
  await requireUser(["SUPER_ADMIN"]);
  const admins = await db.user.findMany({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] } }, orderBy: { createdAt: "asc" } });
  return (
    <div className="grid max-w-5xl gap-5 lg:grid-cols-2">
      <div>
        <PageTitle title="Admin accounts" sub="Only the super admin can add or remove admins." />
        <Card className="divide-y divide-line">
          {admins.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-medium">{a.name} <span className="text-xs text-muted">{a.role === "SUPER_ADMIN" ? "super admin" : "admin"}</span></p>
                <p className="text-xs text-muted">{a.email} · since {fmtDate(a.createdAt)} · {a.status.toLowerCase()}</p>
              </div>
              {a.role === "ADMIN" && a.status === "ACTIVE" && <ActionButton action={removeAdmin.bind(null, a.id)} variant="ghost" confirm="Remove access?">Remove</ActionButton>}
            </div>
          ))}
        </Card>
      </div>
      <Card className="p-5 lg:mt-16 lg:self-start">
        <p className="mb-3 font-semibold">Add an admin</p>
        <ActionForm action={addAdmin} className="space-y-3" resetOnSuccess>
          <Field label="Name"><input name="name" required className={inputCls} /></Field>
          <Field label="Email"><input name="email" type="email" required className={inputCls} /></Field>
          <Field label="Mobile (optional)"><input name="phone" className={inputCls} /></Field>
          <Field label="Temporary password"><input name="password" type="text" required minLength={8} className={inputCls} /></Field>
          <SubmitButton>Create admin</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
