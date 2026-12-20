import * as auth from "@/lib/actions/auth";
import * as driver from "@/lib/actions/driver";
import * as places from "@/lib/actions/places";
import * as ride from "@/lib/actions/ride";
import { json, run } from "@/lib/mobile-api";

// POST /api/v1/rpc/<action> — the app calls the website's own server actions (same checks, same rules).
//   Form actions (sign-up, login, profile, car…):  multipart/form-data, or JSON { form: { field: value | value[] } }
//   Other actions:                                 JSON { args: [...] }   (the action's own arguments, in order)
// Only the passenger / chauffeur actions below can be called; admin actions stay on the website.

type Fn = (...args: never[]) => Promise<unknown>;

/** Actions written as (prevState, formData) for <form action>. */
const FORM: Record<string, Fn> = {
  signupPassenger: auth.signupPassenger,
  signupDriver: auth.signupDriver,
  login: auth.login,
  completeProfile: auth.completeProfile,
  changePassword: auth.changePassword,
  updateProfile: auth.updateProfile,
  requestPasswordReset: auth.requestPasswordReset,
  saveCar: driver.saveCar,
  saveDocDetails: driver.saveDocDetails,
  saveRoute: driver.saveRoute,
};

/** Actions called with plain arguments. */
const ARGS: Record<string, Fn> = {
  logout: auth.logout,
  uploadDocument: driver.uploadDocument,
  deleteRoute: driver.deleteRoute,
  toggleRoute: driver.toggleRoute,
  setAcceptAnywhere: driver.setAcceptAnywhere,
  submitForVerification: driver.submitForVerification,
  goOnline: driver.goOnline,
  goOffline: driver.goOffline,
  addPlace: places.addPlace,
  importPlace: places.importPlace,
  savePlaceForUser: places.savePlaceForUser,
  removeSavedPlace: places.removeSavedPlace,
  createRide: ride.createRide,
  acceptOffer: ride.acceptOffer,
  driverOnTheWay: ride.driverOnTheWay,
  respondAssignment: ride.respondAssignment,
  sharePickup: ride.sharePickup,
  driverPickup: ride.driverPickup,
  startRide: ride.startRide,
  completeRide: ride.completeRide,
  passengerFinished: ride.passengerFinished,
  quoteExtension: ride.quoteExtension,
  requestExtension: ride.requestExtension,
  cancelExtension: ride.cancelExtension,
  respondExtension: ride.respondExtension,
  cancelRide: ride.cancelRide,
  rateRide: ride.rateRide,
  reportIssue: ride.reportIssue,
};

function toFormData(form: unknown) {
  const fd = new FormData();
  if (!form || typeof form !== "object") return fd;
  for (const [k, v] of Object.entries(form as Record<string, unknown>)) {
    if (v == null) continue;
    for (const item of Array.isArray(v) ? v : [v]) fd.append(k, String(item));
  }
  return fd;
}

export async function POST(request: Request, ctx: RouteContext<"/api/v1/rpc/[name]">) {
  const { name } = await ctx.params;
  const formFn = Object.hasOwn(FORM, name) ? FORM[name] : null;
  const argsFn = Object.hasOwn(ARGS, name) ? ARGS[name] : null;
  if (!formFn && !argsFn) return json({ error: "Unknown action." }, 404);

  const multipart = (request.headers.get("content-type") ?? "").includes("multipart/form-data");
  let fd: FormData | null = null;
  let args: unknown[] = [];
  try {
    if (multipart) fd = await request.formData();
    else {
      const body = (await request.json().catch(() => ({}))) as { form?: unknown; args?: unknown };
      if (formFn) fd = toFormData(body.form);
      else args = Array.isArray(body.args) ? body.args.slice(0, 6) : [];
    }
  } catch {
    return json({ error: "Could not read the request." }, 400);
  }

  return run(request, async () => {
    if (formFn) return (formFn as (s: null, f: FormData) => Promise<unknown>)(null, fd ?? new FormData());
    // uploadDocument(fd) takes the form itself
    if (fd) return (argsFn as (f: FormData) => Promise<unknown>)(fd);
    return (argsFn as (...a: unknown[]) => Promise<unknown>)(...args);
  });
}
