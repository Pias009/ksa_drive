"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { inputCls } from "@/components/ui";
import { saveCategory } from "@/lib/actions/admin";

export function CategoryRow({ c }: { c: { id: string; name: string; minSeats: number; multiplier: number; enabled: boolean } }) {
  return (
    <ActionForm action={saveCategory.bind(null, c.id)} className="grid grid-cols-2 items-center gap-2 rounded-xl bg-cream p-2 sm:grid-cols-[2fr_1fr_1fr_auto_auto]">
      <input name="name" defaultValue={c.name} className={inputCls} aria-label="Name" />
      <label className="flex items-center gap-1 text-xs text-muted">Seats <input name="minSeats" type="number" min="1" defaultValue={c.minSeats} className={inputCls} /></label>
      <label className="flex items-center gap-1 text-xs text-muted">× <input name="multiplier" type="number" step="0.05" min="0.5" defaultValue={c.multiplier} className={inputCls} /></label>
      <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="enabled" defaultChecked={c.enabled} className="accent-brand-600" /> On</label>
      <SubmitButton size="sm" variant="secondary">Save</SubmitButton>
    </ActionForm>
  );
}
