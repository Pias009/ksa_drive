"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, inputCls } from "@/components/ui";
import { changePassword, updateProfile } from "@/lib/actions/auth";

type City = { id: string; nameEn: string };

export function ProfileForms({ user, cities }: { user: { name: string; phone: string; cityId: string; email: string | null; hasPassword: boolean }; cities: City[] }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <p className="mb-4 font-semibold">Account</p>
        <ActionForm action={updateProfile} className="space-y-3">
          {user.email && <Field label="Email"><input value={user.email} disabled className={inputCls} /></Field>}
          <Field label="Full name"><input name="name" defaultValue={user.name} required className={inputCls} /></Field>
          <div className={cities.length ? "grid grid-cols-2 gap-3" : ""}>
            <Field label="Mobile"><input name="phone" type="tel" defaultValue={user.phone} required className={inputCls} /></Field>
            {/* chauffeurs serve all of Saudi Arabia, so they get no city field */}
            {cities.length > 0 && (
              <Field label="City">
                <select name="cityId" defaultValue={user.cityId} className={inputCls}>
                  {cities.map((c) => <option key={c.id} value={c.id}>{c.nameEn}</option>)}
                </select>
              </Field>
            )}
          </div>
          <SubmitButton>Save</SubmitButton>
        </ActionForm>
      </Card>
      <Card className="p-5">
        <p className="mb-4 font-semibold">{user.hasPassword ? "Change password" : "Set a password"}</p>
        <ActionForm action={changePassword} className="space-y-3" resetOnSuccess>
          {user.hasPassword && <Field label="Current password"><input name="current" type="password" required className={inputCls} /></Field>}
          <Field label="New password" hint="At least 8 characters"><input name="next" type="password" required minLength={8} className={inputCls} /></Field>
          <SubmitButton variant="secondary">Update password</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
