"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, inputCls } from "@/components/ui";
import type { ActionState } from "@/lib/action-state";

type City = { id: string; nameEn: string; nameAr: string };

export function AccountForm({
  action,
  cities,
  submitLabel,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  cities: City[];
  submitLabel: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <ActionForm action={action} className="space-y-4">
      <Field label="Full name">
        <input name="name" required autoComplete="name" className={inputCls} placeholder="e.g. Mohammed Al-Saud" />
      </Field>
      <Field label="Email (Gmail)">
        <input name="email" type="email" required autoComplete="email" className={inputCls} placeholder="you@gmail.com" />
      </Field>
      <Field label="Mobile number" hint="Saudi number. Shared with your driver/passenger only after a ride is accepted.">
        <div className="flex">
          <span className="inline-flex h-11 items-center rounded-l-xl border border-r-0 border-line bg-stone-50 px-3 text-sm text-muted">+966</span>
          <input name="phone" type="tel" inputMode="tel" required autoComplete="tel-national" className={`${inputCls} rounded-l-none`} placeholder="5X XXX XXXX" />
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="City">
          <select name="cityId" required defaultValue="" className={inputCls}>
            <option value="" disabled>Choose…</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nameEn} · {c.nameAr}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Gender" hint="Used for women-only rides">
          <select name="gender" required defaultValue="" className={inputCls}>
            <option value="" disabled>Choose…</option>
            <option value="MALE">Male</option>
            <option value="FEMALE">Female</option>
          </select>
        </Field>
      </div>
      <Field label="Password" hint="At least 8 characters">
        <div className="relative">
          <input name="password" type={show ? "text" : "password"} required minLength={8} autoComplete="new-password" className={`${inputCls} pr-16`} />
          <button type="button" onClick={() => setShow(!show)} className="absolute inset-y-0 right-2 my-auto h-8 rounded-lg px-2 text-xs font-medium text-brand-700 hover:bg-brand-50">
            {show ? "Hide" : "Show"}
          </button>
        </div>
      </Field>
      <SubmitButton size="lg" className="w-full" pendingText="Creating account…">
        {submitLabel}
      </SubmitButton>
      <p className="text-center text-xs text-muted">
        By continuing you agree to our <a href="/terms" className="underline">Terms</a> and <a href="/privacy" className="underline">Privacy Policy</a>.
      </p>
    </ActionForm>
  );
}
