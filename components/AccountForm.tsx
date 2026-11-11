"use client";

import { useState } from "react";
import { FloatField, FloatSelect } from "@/components/auth/FloatField";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Icon } from "@/components/icons";
import type { ActionState } from "@/lib/action-state";
import { cn } from "@/lib/utils";

type City = { id: string; nameEn: string; nameAr: string };

/** 0–4: length, then a mix of cases, digits and symbols. */
function strength(pw: string) {
  if (pw.length < 8) return pw.length ? 1 : 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  return Math.min(4, 1 + (pw.length >= 12 ? 1 : 0) + (kinds >= 3 ? 2 : kinds >= 2 ? 1 : 0));
}
const STRENGTH_TONE = ["bg-line", "bg-rose-500", "bg-amber-500", "bg-brand-400", "bg-emerald-500"];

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
  const [score, setScore] = useState(0);
  return (
    <ActionForm action={action} className="auth-stagger space-y-3">
      <FloatField name="name" label="Full name" icon="user" required autoComplete="name" />
      <FloatField name="email" label="Email" icon="mail" type="email" required autoComplete="email" />
      <FloatField name="phone" label="Mobile number" lead="+966" type="tel" inputMode="tel" required autoComplete="tel-national" />

      <FloatSelect name="cityId" label="City" icon="building" required defaultValue="">
        <option value="" disabled hidden>
          Choose
        </option>
        {cities.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nameEn} · {c.nameAr}
          </option>
        ))}
      </FloatSelect>

      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="sr-only">Gender</legend>
        {[
          { value: "MALE", label: "Male" },
          { value: "FEMALE", label: "Female" },
        ].map((g) => (
          <label key={g.value} className="relative cursor-pointer">
            <input type="radio" name="gender" value={g.value} required className="peer absolute inset-0 opacity-0" />
            <span className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-white/90 text-[15px] font-medium text-muted transition-all peer-checked:border-brand-600 peer-checked:bg-brand-600 peer-checked:text-white peer-checked:shadow-md peer-checked:shadow-brand-900/20 peer-focus-visible:ring-4 peer-focus-visible:ring-brand-100 hover:border-brand-300 active:scale-[0.98]">
              {g.label}
            </span>
          </label>
        ))}
      </fieldset>

      <div>
        <FloatField
          name="password"
          label="Password"
          icon="lock"
          type={show ? "text" : "password"}
          required
          minLength={8}
          autoComplete="new-password"
          onInput={(e) => setScore(strength(e.currentTarget.value))}
          trailing={
            <button
              type="button"
              onClick={() => setShow(!show)}
              aria-label={show ? "Hide password" : "Show password"}
              aria-pressed={show}
              className="flex size-11 items-center justify-center rounded-xl text-muted transition-colors hover:bg-brand-50 hover:text-brand-700"
            >
              <Icon name={show ? "eyeOff" : "eye"} size={19} />
            </button>
          }
        />
        <div className="mt-2 grid grid-cols-4 gap-1.5 px-1" aria-hidden>
          {[1, 2, 3, 4].map((i) => (
            <span key={i} className="h-1 overflow-hidden rounded-full bg-line">
              <span className={cn("block h-full origin-left rounded-full transition-transform duration-300", STRENGTH_TONE[score], i <= score ? "scale-x-100" : "scale-x-0")} />
            </span>
          ))}
        </div>
      </div>

      <SubmitButton size="lg" className="group mt-2 w-full rounded-2xl" pendingText="Creating account…">
        {submitLabel}
        <Icon name="arrowRight" size={19} className="transition-transform group-hover:translate-x-1" />
      </SubmitButton>
      <p className="text-center text-xs text-muted">
        <a href="/terms" className="underline-offset-2 hover:underline">Terms</a> · <a href="/privacy" className="underline-offset-2 hover:underline">Privacy</a>
      </p>
    </ActionForm>
  );
}
