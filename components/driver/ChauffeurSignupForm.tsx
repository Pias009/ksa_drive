"use client";

import { useState, type ReactNode } from "react";
import { GenderField, PasswordField } from "@/components/AccountForm";
import { FloatField, FloatSelect } from "@/components/auth/FloatField";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Icon } from "@/components/icons";
import { signupDriver } from "@/lib/actions/auth";
import { DRIVER_EXPERIENCE, DRIVER_LANGUAGES } from "@/lib/constants";
import { cn } from "@/lib/utils";

/** Today minus `years`, as yyyy-mm-dd (local), for the date-of-birth limits. */
const yearsAgo = (years: number) => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  return d.toISOString().slice(0, 10);
};

/**
 * Chauffeur sign-up, step 1 of 5: Saudi Arabia only (Saudi mobile, National ID or Iqama), no city.
 * Car, documents and routes follow in /driver/onboarding.
 */
export function ChauffeurSignupForm() {
  const [idType, setIdType] = useState<"CITIZEN" | "RESIDENT">("CITIZEN");
  return (
    <ActionForm action={signupDriver} className="auth-stagger space-y-5">
      <Section n={1} title="About you">
        <FloatField name="name" label="Full name (as on your ID)" icon="user" required autoComplete="name" />
        <FloatField name="email" label="Email" icon="mail" type="email" required autoComplete="email" />
        <FloatField name="phone" label="Saudi mobile number" lead="+966" type="tel" inputMode="tel" required autoComplete="tel-national" />
        <FloatField name="birthDate" label="Date of birth" icon="clock" type="date" required min={yearsAgo(80)} max={yearsAgo(18)} />
        <GenderField />
      </Section>

      <Section n={2} title="Identity" hint="Saudi citizens use their National ID, residents their Iqama.">
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="sr-only">ID type</legend>
          {(
            [
              { value: "CITIZEN", label: "Saudi citizen", sub: "National ID" },
              { value: "RESIDENT", label: "Resident", sub: "Iqama" },
            ] as const
          ).map((o) => (
            <label key={o.value} className="relative cursor-pointer">
              <input
                type="radio"
                name="idType"
                value={o.value}
                checked={idType === o.value}
                onChange={() => setIdType(o.value)}
                className="peer absolute inset-0 opacity-0"
              />
              <span className="flex h-16 flex-col items-center justify-center rounded-2xl border border-line bg-white/90 text-[15px] font-semibold text-ink transition-all peer-checked:border-brand-600 peer-checked:bg-brand-600 peer-checked:text-white peer-focus-visible:ring-4 peer-focus-visible:ring-brand-100 hover:border-brand-300">
                {o.label}
                <span className="text-xs font-normal opacity-75">{o.sub}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <FloatField
          name="nationalId"
          label={idType === "CITIZEN" ? "National ID number (starts with 1)" : "Iqama number (starts with 2)"}
          icon="shieldCheck"
          inputMode="numeric"
          pattern={idType === "CITIZEN" ? "1\\d{9}" : "2\\d{9}"}
          maxLength={10}
          required
          title="10 digits"
        />
      </Section>

      <Section n={3} title="Driving experience">
        <FloatSelect name="experienceYears" label="Years driving in Saudi Arabia" icon="road" required defaultValue="">
          <option value="" disabled hidden>
            Choose
          </option>
          {DRIVER_EXPERIENCE.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </FloatSelect>
        <fieldset>
          <legend className="mb-2 px-1 text-sm font-medium text-ink">Languages you speak</legend>
          <div className="flex flex-wrap gap-2">
            {DRIVER_LANGUAGES.map((l) => (
              <label key={l} className="relative cursor-pointer">
                <input type="checkbox" name="languages" value={l} defaultChecked={l === "Arabic"} className="peer absolute inset-0 opacity-0" />
                <span className="flex h-11 items-center rounded-full border border-line bg-white/90 px-4 text-sm font-medium text-muted transition-all peer-checked:border-brand-600 peer-checked:bg-brand-600 peer-checked:text-white peer-focus-visible:ring-4 peer-focus-visible:ring-brand-100 hover:border-brand-300">
                  {l}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </Section>

      <Section n={4} title="Account">
        <PasswordField />
      </Section>

      <SubmitButton size="lg" className="group w-full rounded-2xl" pendingText="Creating account…">
        Continue to car details
        <Icon name="arrowRight" size={19} className="transition-transform group-hover:translate-x-1" />
      </SubmitButton>
      <p className="text-center text-xs text-muted">
        By continuing you agree to our <a href="/terms" className="underline underline-offset-2">Terms</a> and{" "}
        <a href="/privacy" className="underline underline-offset-2">Privacy policy</a>.
      </p>
    </ActionForm>
  );
}

function Section({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl bg-white/85 p-5 shadow-sm ring-1 ring-line backdrop-blur sm:p-6">
      <h2 className="flex items-center gap-3 text-base font-semibold text-ink">
        <span className={cn("flex size-7 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700")}>{n}</span>
        {title}
      </h2>
      {hint && <p className="mt-1 pl-10 text-xs text-muted">{hint}</p>}
      <div className="mt-4 space-y-3">{children}</div>
    </section>
  );
}
