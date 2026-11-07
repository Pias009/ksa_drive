import fs from "node:fs/promises";
import { getUser, isAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { resolveUpload } from "@/lib/uploads";

const MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", svg: "image/svg+xml" };

// Private driver files: admins and the owner can see everything;
// any logged-in user can see a driver's profile PHOTO (shown on offers).
export async function GET(_req: Request, ctx: RouteContext<"/api/files/[...path]">) {
  const { path: parts } = await ctx.params;
  const rel = parts.join("/");
  const user = await getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const doc = await db.driverDocument.findFirst({ where: { file: rel }, include: { driver: true } });
  if (!doc) return new Response("Not found", { status: 404 });
  const allowed = isAdmin(user.role) || doc.driver.userId === user.id || doc.type === "PHOTO";
  if (!allowed) return new Response("Forbidden", { status: 403 });

  try {
    const data = await fs.readFile(resolveUpload(rel));
    const ext = rel.split(".").pop() ?? "";
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": MIME[ext] ?? "application/octet-stream",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
