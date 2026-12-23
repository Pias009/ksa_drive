import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, inputCls } from "@/components/ui";
import { sendAdminAlert } from "@/lib/actions/dev";

export function AlertForm() {
  return (
    <Card className="p-5">
      <ActionForm action={sendAdminAlert} className="space-y-3" resetOnSuccess>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Level">
            <select name="level" className={inputCls}>
              <option value="INFO">Info</option>
              <option value="WARN">Warning</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </Field>
          <Field label="Opens this page">
            <select name="url" className={inputCls}>
              <option value="/admin">Dashboard</option>
              <option value="/admin/live-map">Live map</option>
              <option value="/admin/active-drivers">Active chauffeurs</option>
              <option value="/admin/bookings">Bookings</option>
            </select>
          </Field>
        </div>
        <Field label="Title"><input name="title" required minLength={3} maxLength={80} placeholder="e.g. GPS is late for 3 chauffeurs" className={inputCls} /></Field>
        <Field label="Message"><textarea name="body" required minLength={3} maxLength={300} rows={3} className={`${inputCls} h-auto py-2 sm:h-auto`} /></Field>
        <SubmitButton>Send alert to admins</SubmitButton>
      </ActionForm>
    </Card>
  );
}
