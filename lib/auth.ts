import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/lib/db";
import { SESSION_COOKIE, sessionCookieOptions, signSession, verifySession, homeFor, type Role } from "@/lib/session";

export class ActionError extends Error {}

export async function sessionCookie(user: { id: string; role: Role }) {
  const token = await signSession({ sub: user.id, role: user.role });
  return {
    name: SESSION_COOKIE,
    value: token,
    options: sessionCookieOptions(),
  };
}

/** Create the long-lived session cookie for the user (renewed by proxy.ts while they use the app). */
export async function startSession(user: { id: string; role: Role }) {
  const c = await sessionCookie(user);
  (await cookies()).set(c.name, c.value, c.options);
}

/** Clear the session cookie. */
export async function endSession() {
  const c = await cookies();
  c.delete(SESSION_COOKIE);
}

const findSessionUser = (id: string) =>
  db.user.findUnique({
    where: { id },
    include: { city: true, driver: { include: { category: true, currentPlace: true } } },
  });

/**
 * Current user (fresh from DB) or null. Null only when there is no valid session, the account no longer exists,
 * or it is suspended/banned. A database hiccup is retried and never logs the person out: if the database stays
 * unreachable the error is thrown (error page with "Try again") instead of sending them to the login page.
 */
const getSession = cache(async () => verifySession((await cookies()).get(SESSION_COOKIE)?.value));

export const getUser = cache(async () => {
  const session = await getSession();
  if (!session) return null;
  let user: Awaited<ReturnType<typeof findSessionUser>>;
  try {
    user = await findSessionUser(session.sub);
  } catch (err) {
    console.error("getUser: database error, retrying", err);
    await new Promise((r) => setTimeout(r, 400));
    user = await findSessionUser(session.sub);
  }
  if (!user || user.status !== "ACTIVE") return null;
  return user;
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getUser>>>;

const ADMIN_ROLES: Role[] = ["ADMIN", "SUPER_ADMIN"];

export function isAdmin(role: string) {
  return ADMIN_ROLES.includes(role as Role);
}

/**
 * For pages: redirect away if not logged in / wrong role.
 * A cookie that no longer matches the account (deleted, suspended, role changed) goes to /auth/sync, which clears or
 * re-issues it; otherwise proxy.ts (cookie role) and this check (database role) would bounce the person in a loop.
 */
export async function requireUser(roles?: Role[]): Promise<CurrentUser> {
  const session = await getSession();
  if (!session) redirect("/login");
  const user = await getUser();
  if (!user || user.role !== session.role) redirect("/auth/sync");
  if (roles && !roles.includes(user.role as Role) && !isAdmin(user.role)) {
    redirect(homeFor(user.role as Role));
  }
  return user;
}

export const requirePassenger = () => requireUser(["PASSENGER", ...ADMIN_ROLES]);
export const requireDriver = () => requireUser(["DRIVER", ...ADMIN_ROLES]);
export const requireAdmin = () => requireUser(ADMIN_ROLES);

/** Dev panel pages. Checks the role itself: requireUser(["SUPER_ADMIN"]) also lets normal admins through. */
export async function requireSuperAdmin(): Promise<CurrentUser> {
  const user = await requireUser(ADMIN_ROLES);
  if (user.role !== "SUPER_ADMIN") redirect(homeFor(user.role as Role));
  return user;
}

/** Dev panel actions: throws unless the user is the super admin. */
export async function authSuperAdmin(): Promise<CurrentUser> {
  const user = await authUser(ADMIN_ROLES);
  if (user.role !== "SUPER_ADMIN") throw new ActionError("Only the super admin can do this.");
  return user;
}

/**
 * Home / sign-up screens: a passenger or chauffeur already logged in (checked against the database, so a stale
 * cookie doesn't count) goes straight to their part of the app instead of signing up or logging in again.
 * Admins stay on the page they opened (they check the public links); the user is returned for a notice.
 */
export async function redirectIfLoggedIn() {
  const user = await getUser();
  if (user && !isAdmin(user.role)) redirect(homeFor(user.role as Role));
  return user;
}

/** For server actions / route handlers: throw instead of redirect. */
export async function authUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await getUser();
  if (!user) throw new ActionError("Please log in again.");
  if (roles && !roles.includes(user.role as Role) && !isAdmin(user.role)) {
    throw new ActionError("Not allowed.");
  }
  return user;
}
