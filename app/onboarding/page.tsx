import { AuthShell } from "@/components/AuthShell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, inputCls } from "@/components/ui";
import { completeProfile } from "@/lib/actions/auth";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata = { title: "Complete your profile" };

export default async function Onboarding() {
  const user = await requireUser(["PASSENGER", "DRIVER"]);
  const cities = await db.city.findMany({ where: { enabled: true }, orderBy: { nameEn: "asc" } });
  return (
    <AuthShell title={`Welcome, ${user.name.split(" ")[0]}`} sub="One last step: your mobile number is required so your chauffeur or passenger can reach you.">
      <ActionForm action={completeProfile} className="space-y-4">
        <Field label="Mobile number">
          <div className="flex">
            <span className="inline-flex h-11 items-center rounded-l-xl border border-r-0 border-line bg-stone-50 px-3 text-sm text-muted">+966</span>
            <input name="phone" type="tel" required defaultValue={user.phone ?? ""} className={`${inputCls} rounded-l-none`} placeholder="5X XXX XXXX" />
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="City">
            <select name="cityId" required defaultValue={user.cityId ?? ""} className={inputCls}>
              <option value="" disabled>Choose…</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>{c.nameEn}</option>
              ))}
            </select>
          </Field>
          <Field label="Gender">
            <select name="gender" required defaultValue={user.gender ?? ""} className={inputCls}>
              <option value="" disabled>Choose…</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
            </select>
          </Field>
        </div>
        <SubmitButton size="lg" className="w-full">Continue</SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}
