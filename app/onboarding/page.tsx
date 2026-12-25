import { AuthShell } from "@/components/AuthShell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Field, inputCls } from "@/components/ui";
import { completeProfile } from "@/lib/actions/auth";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Complete your profile" };

export default async function Onboarding() {
  const user = await requireUser(["PASSENGER", "DRIVER"]);
  return (
    <AuthShell title={`Welcome, ${user.name.split(" ")[0]}`} sub="One last step: your mobile number is required so your chauffeur or passenger can reach you.">
      <ActionForm action={completeProfile} className="space-y-4">
        <Field label="Mobile number">
          <div className="flex">
            <span className="inline-flex h-12 items-center rounded-l-xl sm:h-11 border border-r-0 border-line bg-stone-50 px-3 text-sm text-muted">+966</span>
            <input name="phone" type="tel" required defaultValue={user.phone ?? ""} className={`${inputCls} rounded-l-none`} placeholder="5X XXX XXXX" />
          </div>
        </Field>
        <SubmitButton size="lg" className="w-full">Continue</SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}
