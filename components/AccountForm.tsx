"use client";

import { useState } from "react";
import { FloatField, FloatSelect } from "@/components/auth/FloatField";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Icon } from "@/components/icons";
import type { ActionState } from "@/lib/action-state";
import { cn } from "@/lib/utils";

export type CountryOption = { code: string; name: string; dial: string; flag: string };

/** 0–4: length, then a mix of cases, digits and symbols. */
function strength(pw: string) {
  if (pw.length < 8) return pw.length ? 1 : 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  return Math.min(4, 1 + (pw.length >= 12 ? 1 : 0) + (kinds >= 3 ? 2 : kinds >= 2 ? 1 : 0));
}
const STRENGTH_TONE = ["bg-line", "bg-rose-500", "bg-amber-500", "bg-brand-400", "bg-emerald-500"];

/** Password with show/hide. Sign-up also gets the 8-character rule and a strength meter; log-in (`existing`) does not. */
export function PasswordField({ existing = false }: { existing?: boolean }) {
  const [show, setShow] = useState(false);
  const [score, setScore] = useState(0);
  return (
    <div>
      <FloatField
        name="password"
        label="Password"
        icon="lock"
        type={show ? "text" : "password"}
        required
        minLength={existing ? undefined : 8}
        autoComplete={existing ? "current-password" : "new-password"}
        onInput={existing ? undefined : (e) => setScore(strength(e.currentTarget.value))}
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
      {!existing && (
        <div className="mt-2 grid grid-cols-4 gap-1.5 px-1" aria-hidden>
          {[1, 2, 3, 4].map((i) => (
            <span key={i} className="h-1 overflow-hidden rounded-full bg-line">
              <span className={cn("block h-full origin-left rounded-full transition-transform duration-300", STRENGTH_TONE[score], i <= score ? "scale-x-100" : "scale-x-0")} />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Customer sign-up: name, nationality, mobile number, password. The number has its own dial code (+966 to start with). */
export function AccountForm({
  action,
  countries,
  submitLabel,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  countries: CountryOption[];
  submitLabel: string;
}) {
  const [country, setCountry] = useState("SA");
  const dial = countries.find((c) => c.code === country)?.dial ?? "966";
  return (
    <ActionForm action={action} className="auth-stagger space-y-3">
      <FloatField name="name" label="Full name" icon="user" required autoComplete="name" />

      <FloatSelect name="nationality" label="Nationality" icon="flag" required defaultValue="">
        <option value="" disabled hidden>
          Choose
        </option>
        {countries.map((c) => (
          <option key={c.code} value={c.code}>
            {c.flag} {c.name}
          </option>
        ))}
      </FloatSelect>
      <FloatField
        name="phone"
        label="Mobile number"
        lead={`+${dial}`}
        leadSelect={
          <select
            name="country"
            aria-label="Country code"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="pointer-events-auto absolute inset-0 w-full cursor-pointer text-base opacity-0"
          >
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.flag} {c.name} (+{c.dial})
              </option>
            ))}
          </select>
        }
        type="tel"
        inputMode="tel"
        required
        autoComplete="tel-national"
      />

      <PasswordField />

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
