"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { authUser, endSession, startSession } from "@/lib/auth";
import { homeFor, type Role } from "@/lib/session";
import { normalizeSaudiPhone } from "@/lib/utils";
import { safe, type ActionState } from "@/lib/action-state";

const accountSchema = z.object({
  name: z.string().trim().min(3, "Enter your full name."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  phone: z.string().transform((v, ctx) => {
    const p = normalizeSaudiPhone(v);
    if (!p) ctx.addIssue({ code: "custom", message: "Enter a Saudi mobile number like 05X XXX XXXX." });
    return p ?? "";
  }),
  password: z.string().min(8, "Password must be at least 8 characters."),
  cityId: z.string().min(1, "Choose your city."),
  gender: z.enum(["MALE", "FEMALE"], { message: "Choose gender." }),
});

function firstError(e: z.ZodError) {
  return e.issues[0]?.message ?? "Please check the form.";
}

async function ensureUnique(email: string, phone: string) {
  const existing = await db.user.findFirst({ where: { OR: [{ email }, { phone }] } });
  if (existing) {
    throw new Error(existing.email === email ? "This email is already registered. Log in instead." : "This phone number is already registered.");
  }
}

export async function signupPassenger(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = accountSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const res = await safe(async () => {
    const d = parsed.data;
    await ensureUnique(d.email, d.phone);
    const user = await db.user.create({
      data: { role: "PASSENGER", name: d.name, email: d.email, phone: d.phone, passwordHash: await bcrypt.hash(d.password, 10), cityId: d.cityId, gender: d.gender },
    });
    await startSession({ id: user.id, role: "PASSENGER" });
  });
  if (res?.error) return res;
  redirect("/ride");
}

export async function signupDriver(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = accountSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const res = await safe(async () => {
    const d = parsed.data;
    await ensureUnique(d.email, d.phone);
    const user = await db.user.create({
      data: {
        role: "DRIVER", name: d.name, email: d.email, phone: d.phone, passwordHash: await bcrypt.hash(d.password, 10), cityId: d.cityId, gender: d.gender,
        driver: { create: {} },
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
  const phone = normalizeSaudiPhone(id);
  const user = await db.user.findFirst({ where: { OR: [{ email: id }, ...(phone ? [{ phone }] : [])] } });
  if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
    return { error: user && !user.passwordHash ? "This account uses Google sign-in." : "Wrong email/phone or password." };
  }
  if (user.status !== "ACTIVE") return { error: `Your account is ${user.status.toLowerCase()}. Contact support.` };
  if (next.startsWith("/admin") && !["ADMIN", "SUPER_ADMIN"].includes(user.role)) {
    return { error: "This account does not have admin privileges." };
  }
  await startSession({ id: user.id, role: user.role as Role });
  const home = homeFor(user.role as Role);
  redirect(next && next.startsWith(home) ? next : home);
}

export async function logout() {
  await endSession();
  redirect("/welcome");
}

/** After Google sign-in: collect the phone number (required), city and gender. */
export async function completeProfile(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await authUser(["PASSENGER", "DRIVER"]);
  const phone = normalizeSaudiPhone(String(fd.get("phone") ?? ""));
  const cityId = String(fd.get("cityId") ?? "");
  const gender = String(fd.get("gender") ?? "");
  if (!phone) return { error: "Enter a Saudi mobile number like 05X XXX XXXX." };
  if (!cityId) return { error: "Choose your city." };
  if (gender !== "MALE" && gender !== "FEMALE") return { error: "Choose gender." };
  const taken = await db.user.findFirst({ where: { phone, NOT: { id: user.id } } });
  if (taken) return { error: "This phone number is already registered." };
  await db.user.update({ where: { id: user.id }, data: { phone, cityId, gender } });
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
    const phone = normalizeSaudiPhone(String(fd.get("phone") ?? ""));
    const cityId = String(fd.get("cityId") ?? "") || user.cityId;
    if (name.length < 3) throw new Error("Enter your full name.");
    if (!phone) throw new Error("Enter a valid Saudi mobile number.");
    await db.user.update({ where: { id: user.id }, data: { name, phone, cityId } });
    return { ok: "Profile updated." };
  });
}
