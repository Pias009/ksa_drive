import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/lib/db";
import { SESSION_COOKIE, SESSION_DAYS, signSession, verifySession, homeFor, type Role } from "@/lib/session";

export async function sessionCookie(user: { id: string; role: Role }) {
  const token = await signSession({ sub: user.id, role: user.role });
  return {
    name: SESSION_COOKIE,
    value: token,
    options: {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_DAYS * 24 * 60 * 60,
    },
  };
}

export async function startSession(user: { id: string; role: Role }) {
  const c = await sessionCookie(user);
  (await cookies()).set(c.name, c.value, c.options);
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Current user (fresh from DB) or null. Suspended/banned users count as logged out. */
export const getUser = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await verifySession(token);
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.sub },
    include: { city: true, driver: { include: { category: true, currentPlace: true } } },
  });
  if (!user || user.status !== "ACTIVE") return null;
  return user;
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getUser>>>;

const ADMIN_ROLES: Role[] = ["ADMIN", "SUPER_ADMIN"];

export function isAdmin(role: string) {
  return ADMIN_ROLES.includes(role as Role);
}

/** For pages: redirect away if not logged in / wrong role. */
export async function requireUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await getUser();
  if (!user) redirect("/login");
  if (roles && !roles.includes(user.role as Role)) redirect(homeFor(user.role as Role));
  return user;
}

export const requirePassenger = () => requireUser(["PASSENGER", ...ADMIN_ROLES]);
export const requireDriver = () => requireUser(["DRIVER", ...ADMIN_ROLES]);
export const requireAdmin = () => requireUser(ADMIN_ROLES);

/** For server actions / route handlers: throw instead of redirect. */
export async function authUser(roles?: Role[]): Promise<CurrentUser> {
  const user = await getUser();
  if (!user) throw new ActionError("Please log in again.");
  if (roles && !roles.includes(user.role as Role)) throw new ActionError("Not allowed.");
  return user;
}

export class ActionError extends Error {}
