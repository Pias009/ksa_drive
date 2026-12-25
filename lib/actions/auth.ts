"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { notifyAdmins } from "@/lib/dispatch";
import { authUser, endSession, startSession } from "@/lib/auth";
import { landingFor, type Role } from "@/lib/session";
import { isCountry, missingDialCode, normalizePhone, phoneFromIdentifier } from "@/lib/phone";
import { normalizeSaudiPhone } from "@/lib/utils";
import { DRIVER_LANGUAGES } from "@/lib/constants";
import { safe, type ActionState } from "@/lib/action-state";
import { getRiyadh } from "@/lib/riyadh";
import { assertLoginAllowed, clearLoginFailures, recordLoginFailure } from "@/lib/login-guard";

const baseAccount = {
  name: z.string().trim().min(3, "Enter your full name."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
};

/**
 * Customers: name, nationality, mobile number, password. `country` is the mobile number's country (its dial code), which
 * need not be the nationality. App versions from before 2026-12-26 send an email and no nationality.
 */
const customerSchema = z
  .object({
    ...baseAccount,
    email: baseAccount.email.optional(),
    nationality: z.string().refine(isCountry, "Choose your nationality.").optional(),
    country: z.string().length(2, "Choose the country code of your mobile number."),
    phone: z.string(),
  })
  .transform((d, ctx) => {
    const phone = normalizePhone(d.phone, d.country);
    if (!phone) ctx.addIssue({ code: "custom", message: d.country === "SA" ? "Enter a Saudi mobile number like 05X XXX XXXX." : "Enter a valid mobile number for the country code you chose." });
    return { ...d, phone: phone ?? "" };
  });

const age = (birth: Date) => (Date.now() - birth.getTime()) / (365.25 * 24 * 3600_000);

/** Chauffeurs: Saudi Arabia only (Saudi mobile, National ID or Iqama), no city. */
const chauffeurSchema = z
  .object({
    ...baseAccount,
    phone: z.string().transform((v, ctx) => {
      const p = normalizeSaudiPhone(v);
      if (!p) ctx.addIssue({ code: "custom", message: "Enter a Saudi mobile number like 05X XXX XXXX." });
      return p ?? "";
    }),
    idType: z.enum(["CITIZEN", "RESIDENT"], { message: "Choose Saudi citizen or resident (Iqama)." }),
    nationalId: z.string().trim().regex(/^\d{10}$/, "National ID / Iqama number must be 10 digits."),
    birthDate: z.coerce.date({ message: "Enter your date of birth." }),
    experienceYears: z.coerce.number().int().min(1, "Choose your driving experience.").max(60),
    languages: z.array(z.enum(DRIVER_LANGUAGES)).min(1, "Choose at least one language you speak."),
  })
  .superRefine((d, ctx) => {
    if (d.idType === "CITIZEN" && !d.nationalId.startsWith("1")) ctx.addIssue({ code: "custom", message: "A Saudi National ID starts with 1." });
    if (d.idType === "RESIDENT" && !d.nationalId.startsWith("2")) ctx.addIssue({ code: "custom", message: "An Iqama number starts with 2." });
    const a = age(d.birthDate);
    if (Number.isNaN(a) || a < 18 || a > 80) ctx.addIssue({ code: "custom", message: "Chauffeurs must be at least 18 years old." });
  });

function firstError(e: z.ZodError) {
  return e.issues[0]?.message ?? "Please check the form.";
}

async function ensureUnique(email: string | undefined, phone: string) {
  const existing = await db.user.findFirst({ where: { OR: [...(email ? [{ email }] : []), { phone }] } });
  if (existing) {
    throw new Error(email && existing.email === email ? "This email is already registered. Log in instead." : "This phone number is already registered. Log in instead.");
  }
}

export async function signupPassenger(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = customerSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const res = await safe(async () => {
    const d = parsed.data;
    await ensureUnique(d.email, d.phone);
    const user = await db.user.create({
      data: { role: "PASSENGER", name: d.name, email: d.email, phone: d.phone, passwordHash: await bcrypt.hash(d.password, 10), cityId: (await getRiyadh())?.id ?? null, country: d.country, nationality: d.nationality }, // no city question: Riyadh is the base city
    });
    await startSession({ id: user.id, role: "PASSENGER" });
  });
  if (res?.error) return res;
  redirect("/ride");
}

export async function signupDriver(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = chauffeurSchema.safeParse({ ...Object.fromEntries(fd), languages: fd.getAll("languages") });
  if (!parsed.success) return { error: firstError(parsed.error) };
  const res = await safe(async () => {
    const d = parsed.data;
    await ensureUnique(d.email, d.phone);
    const user = await db.user.create({
      data: {
        role: "DRIVER", name: d.name, email: d.email, phone: d.phone, passwordHash: await bcrypt.hash(d.password, 10), country: "SA",
        // no city: chauffeurs serve all of Saudi Arabia
        driver: {
          create: { idType: d.idType, nationalId: d.nationalId, birthDate: d.birthDate, experienceYears: d.experienceYears, languages: JSON.stringify(d.languages) },
        },
      },
    });
    await startSession({ id: user.id, role: "DRIVER" });
  });
  if (res?.error) return res;
  redirect("/driver/onboarding");
}

export async function login(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = String(fd.get("identifier") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const next = String(fd.get("next") ?? "");
  if (!id || !password) return { error: "Enter your email/phone and password." };
  if (password.length > 200) return { error: "Wrong email/phone or password." };
  const noDialCode = missingDialCode(id);
  if (noDialCode) return { error: noDialCode };
  try {
    await assertLoginAllowed(id);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Too many attempts. Try again later." };
  }
  const phone = phoneFromIdentifier(id);
  const user = await db.user.findFirst({ where: { OR: [{ email: id }, ...(phone ? [{ phone }] : [])] } });
  if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
    await recordLoginFailure(id);
    return { error: "Wrong email/phone or password." };
  }
  await clearLoginFailures(id);
  if (user.status !== "ACTIVE") return { error: `Your account is ${user.status.toLowerCase()}. Contact support.` };
  if (next.startsWith("/admin") && !["ADMIN", "SUPER_ADMIN"].includes(user.role)) {
    return { error: "This account does not have admin privileges." };
  }
  await startSession({ id: user.id, role: user.role as Role });
  redirect(landingFor(user.role as Role, next));
}

export async function logout() {
  await endSession();
  redirect("/welcome");
}

/** Collect the phone number (required) for an incomplete profile. Customers get Riyadh, the base city. */
export async function completeProfile(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await authUser(["PASSENGER", "DRIVER"]);
  const phone = normalizeSaudiPhone(String(fd.get("phone") ?? ""));
  if (!phone) return { error: "Enter a Saudi mobile number like 05X XXX XXXX." };
  const cityId = user.role === "DRIVER" ? user.cityId : user.cityId ?? (await getRiyadh())?.id ?? null;
  const taken = await db.user.findFirst({ where: { phone, NOT: { id: user.id } } });
  if (taken) return { error: "This phone number is already registered." };
  await db.user.update({ where: { id: user.id }, data: { phone, cityId } });
  redirect(user.role === "DRIVER" ? "/driver/onboarding" : "/ride");
}

export async function changePassword(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser();
    const current = String(fd.get("current") ?? "");
    const next = String(fd.get("next") ?? "");
    if (next.length < 8) throw new Error("New password must be at least 8 characters.");
    if (user.passwordHash && !(await bcrypt.compare(current, user.passwordHash))) throw new Error("Current password is wrong.");
    await db.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next, 10) } });
    return { ok: "Password updated." };
  });
}

export async function updateProfile(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const user = await authUser();
    const name = String(fd.get("name") ?? "").trim();
    const raw = String(fd.get("phone") ?? "");
    // numbers already in +E.164 form are read as-is; otherwise use the account's country (Saudi by default)
    const phone = raw.trim().startsWith("+") ? phoneFromIdentifier(raw) : normalizePhone(raw, user.role === "DRIVER" ? "SA" : user.country ?? "SA");
    const cityId = user.role === "DRIVER" ? user.cityId : String(fd.get("cityId") ?? "") || user.cityId;
    if (name.length < 3) throw new Error("Enter your full name.");
    if (!phone) throw new Error(user.role === "DRIVER" || (user.country ?? "SA") === "SA" ? "Enter a valid Saudi mobile number." : "Enter a valid mobile number.");
    if (user.role === "DRIVER" && !phone.startsWith("+966")) throw new Error("Chauffeurs need a Saudi mobile number.");
    const taken = await db.user.findFirst({ where: { phone, NOT: { id: user.id } } });
    if (taken) throw new Error("This phone number is already registered.");
    await db.user.update({ where: { id: user.id }, data: { name, phone, cityId } });
    return { ok: "Profile updated." };
  });
}

/**
 * "Forgot password?": no email/SMS is sent. The admins get a notification linking to the user,
 * reset the password from the admin panel and share the temporary one by phone.
 * Always answers the same way so it can't be used to check who has an account.
 */
export async function requestPasswordReset(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const id = String(fd.get("identifier") ?? "").trim().toLowerCase();
    if (!id) throw new Error("Enter your email or mobile number.");
    const phone = phoneFromIdentifier(id);
    const user = await db.user.findFirst({
      where: { OR: [{ email: id }, ...(phone ? [{ phone }] : [])], role: { in: ["PASSENGER", "DRIVER"] } },
    });
    if (user) {
      const url = `/admin/users/${user.id}`;
      // one request per account every 15 minutes is enough
      const recent = await db.notification.findFirst({ where: { type: "PASSWORD_RESET", url, createdAt: { gt: new Date(Date.now() - 15 * 60_000) } } });
      if (!recent) {
        const who = user.role === "DRIVER" ? "Chauffeur" : "Customer";
        await notifyAdmins("Password reset request", `${who} ${user.name} (${user.phone ?? user.email}) forgot their password. Reset it and call them with the temporary password.`, url, undefined, "PASSWORD_RESET");
      }
    }
    return { ok: "Request sent. If an account matches, our team will call your mobile number with a temporary password." };
  });
}
