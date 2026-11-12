"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { btn, inputCls } from "@/components/ui";
import { rejectDriver } from "@/lib/actions/admin";

export function RejectForm({ profileId, label }: { profileId: string; label: string }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button onClick={() => setOpen(true)} className={`${btn("secondary")} w-full text-rose-700`}>{label}</button>;
  return (
    <ActionForm action={rejectDriver.bind(null, profileId)} className="space-y-2">
      <textarea name="reason" required rows={3} placeholder="Tell the chauffeur exactly what to fix, e.g. 'Licence photo is blurry, please re-upload.'" className={`${inputCls} h-auto py-2`} />
      <div className="flex gap-2">
        <SubmitButton variant="danger" size="sm">Send to chauffeur</SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className={btn("ghost", "sm")}>Cancel</button>
      </div>
    </ActionForm>
  );
}
