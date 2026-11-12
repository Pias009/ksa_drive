"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { authUser } from "@/lib/auth";
import { DOC_TYPES, type DocTypeKey } from "@/lib/constants";
import { notifyMany } from "@/lib/notify";
import { deleteUpload, fileUrl, saveImage } from "@/lib/uploads";
import { safe, type ActionState } from "@/lib/action-state";

async function myProfile() {
  const user = await authUser(["DRIVER"]);
  const profile = await db.driverProfile.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
  return { user, profile };
}

/** Editing car or documents after approval sends the driver back to review. */
async function markForReview(profileId: string, verification: string) {
  if (verification === "APPROVED" || verification === "REJECTED") {
    await db.driverProfile.update({
      where: { id: profileId },
      data: { verification: "PENDING", availability: "OFFLINE", submittedAt: new Date() },
    });
    await notifyAdminsNewDriver(profileId, true);
  }
}

async function notifyAdminsNewDriver(profileId: string, resubmitted = false) {
  const profile = await db.driverProfile.findUnique({ where: { id: profileId }, include: { user: true } });
  const admins = await db.user.findMany({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] }, status: "ACTIVE" }, select: { id: true } });
  await notifyMany(
    admins.map((a) => ({
      userId: a.id,
      type: "DRIVER_SUBMITTED",
      title: resubmitted ? "Chauffeur updated documents" : "New chauffeur awaiting verification",
      body: `${profile?.user.name} · ${profile?.carMake ?? ""} ${profile?.carModel ?? ""} · ${profile?.plateNumber ?? ""}`,
      url: `/admin/verification/${profileId}`,
    })),
  );
}

const carSchema = z.object({
  carMake: z.string().trim().min(2, "Enter the car make."),
  carModel: z.string().trim().min(1, "Enter the car model."),
  carYear: z.coerce.number().int().min(2005, "Car must be 2005 or newer.").max(new Date().getFullYear() + 1),
  carColor: z.string().trim().min(2, "Enter the car colour."),
  plateNumber: z
    .string()
    .trim()
    .toUpperCase()
    .transform((v) => v.replace(/[^A-Z0-9]/g, ""))
    .refine((v) => /^[A-Z]{3}\d{1,4}$/.test(v), "Plate must be 3 letters and up to 4 digits, e.g. ABJ 4821.")
    .transform((v) => `${v.slice(0, 3)} ${v.slice(3)}`),
  categoryId: z.string().min(1, "Choose a car category."),
  seats: z.coerce.number().int().min(1).max(14),
  hasAC: z.enum(["yes", "no"]),
});

export async function saveCar(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = carSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const res = await safe(async () => {
    const { profile } = await myProfile();
    const d = parsed.data;
    const cat = await db.carCategory.findUnique({ where: { id: d.categoryId } });
    if (!cat) throw new Error("Choose a car category.");
    if (d.seats < cat.minSeats) throw new Error(`${cat.name} needs at least ${cat.minSeats} seats.`);
    const services = fd.getAll("services").map(String);
    await db.driverProfile.update({
      where: { id: profile.id },
      data: { ...d, hasAC: d.hasAC === "yes", services: JSON.stringify(services) },
    });
    await markForReview(profile.id, profile.verification);
  });
  if (res?.error) return res;
  if (fd.get("next")) redirect(String(fd.get("next")));
  revalidatePath("/driver/profile", "layout"); // the You tab and the edit page
  return { ok: "Car details saved." };
}

export async function uploadDocument(fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const { user, profile } = await myProfile();
    const type = String(fd.get("type")) as DocTypeKey;
    if (!DOC_TYPES.some((d) => d.type === type)) throw new Error("Unknown document type.");
    const file = fd.get("file") as File;
    const rel = await saveImage(file, `drivers/${profile.id}`, type);
    const old = await db.driverDocument.findUnique({ where: { driverId_type: { driverId: profile.id, type } } });
    await db.driverDocument.upsert({
      where: { driverId_type: { driverId: profile.id, type } },
      create: { driverId: profile.id, type, file: rel },
      update: { file: rel, status: "PENDING", note: null },
    });
    if (old) await deleteUpload(old.file);
    if (type === "PHOTO") await db.user.update({ where: { id: user.id }, data: { photo: fileUrl(rel) } });
    await markForReview(profile.id, profile.verification);
    return { ok: "Uploaded.", data: { url: fileUrl(rel) } };
  });
}

const detailsSchema = z.object({
  nationalId: z.string().trim().regex(/^[12]\d{9}$/, "National ID / Iqama must be 10 digits starting with 1 or 2."),
  licenseNo: z.string().trim().min(5, "Enter your driving licence number."),
  licenseExpiry: z.coerce.date({ message: "Enter licence expiry date." }),
  registrationNo: z.string().trim().min(3, "Enter the vehicle registration (Istimara) number."),
  insuranceExpiry: z.string().optional(),
});

export async function saveDocDetails(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = detailsSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const res = await safe(async () => {
    const { profile } = await myProfile();
    const d = parsed.data;
    if (d.licenseExpiry < new Date()) throw new Error("Your driving licence has expired.");
    await db.driverProfile.update({
      where: { id: profile.id },
      data: {
        nationalId: d.nationalId,
        licenseNo: d.licenseNo,
        licenseExpiry: d.licenseExpiry,
        registrationNo: d.registrationNo,
        insuranceExpiry: d.insuranceExpiry ? new Date(d.insuranceExpiry) : null,
      },
    });
  });
  if (res?.error) return res;
  if (fd.get("next")) redirect(String(fd.get("next")));
  return { ok: "Document details saved." };
}

export async function saveRoute(_: ActionState, fd: FormData): Promise<ActionState> {
  return safe(async () => {
    const { profile } = await myProfile();
    const points = JSON.parse(String(fd.get("points") ?? "[]")) as string[];
    const clean = points.filter(Boolean);
    if (clean.length < 2) throw new Error("Choose where your route starts and ends.");
    if (new Set(clean).size !== clean.length) throw new Error("Each point on the route must be different.");
    const days = fd.getAll("days").map(Number).filter((n) => n >= 0 && n <= 6);
    if (days.length === 0) throw new Error("Choose at least one day.");
    const startTime = String(fd.get("startTime") || "00:00");
    const endTime = String(fd.get("endTime") || "23:59");
    const places = await db.place.findMany({ where: { id: { in: clean } } });
    if (places.length !== clean.length) throw new Error("Unknown place on route.");
    const count = await db.driverRoute.count({ where: { driverId: profile.id } });
    if (count >= 10) throw new Error("You can save up to 10 routes.");
    await db.driverRoute.create({
      data: {
        driverId: profile.id,
        days: JSON.stringify(days.sort()),
        startTime,
        endTime,
        points: { create: clean.map((placeId, order) => ({ order, placeId })) },
      },
    });
    await db.place.updateMany({ where: { id: { in: clean } }, data: { usageCount: { increment: 1 } } });
    revalidatePath("/driver/routes");
    revalidatePath("/driver/onboarding");
    return { ok: "Route saved." };
  });
}

export async function deleteRoute(routeId: string) {
  const { profile } = await myProfile();
  await db.driverRoute.deleteMany({ where: { id: routeId, driverId: profile.id } });
  revalidatePath("/driver/routes");
  revalidatePath("/driver/onboarding");
}

export async function toggleRoute(routeId: string, active: boolean) {
  const { profile } = await myProfile();
  await db.driverRoute.updateMany({ where: { id: routeId, driverId: profile.id }, data: { active } });
  revalidatePath("/driver/routes");
}

export async function setAcceptAnywhere(value: boolean) {
  const { profile } = await myProfile();
  await db.driverProfile.update({ where: { id: profile.id }, data: { acceptAnywhere: value } });
  revalidatePath("/driver/routes");
  revalidatePath("/driver/onboarding");
}

export async function submitForVerification(): Promise<ActionState> {
  const res = await safe(async () => {
    const { profile } = await myProfile();
    const full = await db.driverProfile.findUnique({ where: { id: profile.id }, include: { documents: true, routes: true } });
    if (!full) throw new Error("Profile not found.");
    if (!full.plateNumber || !full.categoryId) throw new Error("Add your car details first.");
    const missing = DOC_TYPES.filter((d) => d.required && !full.documents.some((x) => x.type === d.type));
    if (missing.length) throw new Error(`Upload: ${missing.map((m) => m.label).join(", ")}.`);
    if (!full.nationalId || !full.licenseNo) throw new Error("Add your ID and licence numbers.");
    if (full.routes.length === 0 && !full.acceptAnywhere) throw new Error("Add at least one route, or accept rides anywhere in your city.");
    await db.driverProfile.update({ where: { id: profile.id }, data: { verification: "PENDING", submittedAt: new Date(), rejectReason: null } });
    await notifyAdminsNewDriver(profile.id);
  });
  if (res?.error) return res;
  redirect("/driver/pending");
}

export async function goOnline(placeId: string): Promise<ActionState> {
  return safe(async () => {
    const { profile } = await myProfile();
    if (profile.verification !== "APPROVED") throw new Error("Your account isn't verified yet.");
    if (profile.availability === "ON_TRIP") throw new Error("Finish your current ride first.");
    const place = await db.place.findUnique({ where: { id: placeId } });
    if (!place) throw new Error("Choose your current area.");
    await db.driverProfile.update({
      where: { id: profile.id },
      data: { availability: "ONLINE", currentPlaceId: place.id, lastSeenAt: new Date() },
    });
    revalidatePath("/driver");
    return { ok: `You're active near ${place.nameEn}.` };
  });
}

export async function goOffline(): Promise<ActionState> {
  return safe(async () => {
    const { profile } = await myProfile();
    if (profile.availability === "ON_TRIP") throw new Error("Finish your current ride first.");
    await db.driverProfile.update({ where: { id: profile.id }, data: { availability: "OFFLINE" } });
    revalidatePath("/driver");
    return { ok: "You're offline." };
  });
}
