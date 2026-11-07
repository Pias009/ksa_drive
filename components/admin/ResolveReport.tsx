"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { inputCls } from "@/components/ui";
import { resolveReport } from "@/lib/actions/admin";

export function ResolveReport({ id }: { id: string }) {
  return (
    <ActionForm action={resolveReport.bind(null, id)} className="mt-3 flex gap-2">
      <input name="note" placeholder="Action taken (sent to reporter)" className={inputCls} />
      <SubmitButton size="md" variant="secondary">Resolve</SubmitButton>
    </ActionForm>
  );
}
